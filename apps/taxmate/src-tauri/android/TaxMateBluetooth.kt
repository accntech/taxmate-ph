package ph.taxmate.desktop

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattServer
import android.bluetooth.BluetoothGattServerCallback
import android.bluetooth.BluetoothGattService
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.bluetooth.le.BluetoothLeAdvertiser
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import androidx.annotation.Keep
import java.util.UUID

/** A bounded, ordered byte stream for the native pairing protocol. */
@Keep
@SuppressLint("MissingPermission")
object TaxMateBluetooth {
  private const val BUFFER_SIZE = 65536
  private const val MAX_CHUNK = 244
  private var active: Connection? = null

  @JvmStatic
  @Synchronized
  fun start(context: Context, token: String, characteristic: String, prompt: Boolean): String? {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val permissions = arrayOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_ADVERTISE)
      if (permissions.any { context.checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }) {
        if (prompt) MainActivity.requestBluetoothPairingPermissions()
        return "Allow nearby-device access, then scan the Bluetooth QR code again."
      }
    }
    val manager = context.getSystemService(BluetoothManager::class.java)
      ?: return "This device has no Bluetooth adapter."
    val radio = manager.adapter ?: return "This device has no Bluetooth adapter."
    if (!radio.isEnabled) return "Turn on Bluetooth and scan the QR code again."
    val advertiser = radio.bluetoothLeAdvertiser
      ?: return "This Android device cannot advertise a Bluetooth LE service."
    val current = active
    if (current != null && !current.closed) return "Bluetooth pairing is already active."
    current?.close()
    val connection = Connection(UUID.fromString(token), UUID.fromString(characteristic), advertiser)
    active = connection
    try {
      if (!connection.open(context, manager)) {
        connection.close()
        active = null
        return "Could not open the Bluetooth pairing service."
      }
    } catch (e: RuntimeException) {
      connection.close()
      active = null
      return "Could not open the Bluetooth pairing service."
    }
    return null
  }

  @JvmStatic
  @Synchronized
  fun connected(token: String): Int {
    val connection = active?.takeIf { it.service.toString() == token && !it.closed } ?: return -1
    return if (connection.peer == null) 0 else 1
  }

  @JvmStatic
  @Synchronized
  fun read(token: String, count: Int): ByteArray? =
    active?.takeIf { it.service.toString() == token && !it.closed }?.incoming?.take(count)

  @JvmStatic
  @Synchronized
  fun write(token: String, bytes: ByteArray): Boolean =
    active?.takeIf { it.service.toString() == token && !it.closed }?.outgoing?.append(bytes) ?: false

  @JvmStatic
  @Synchronized
  fun pending(token: String): Int =
    active?.takeIf { it.service.toString() == token && !it.closed }?.outgoing?.size ?: -1

  @JvmStatic
  @Synchronized
  fun stop(token: String) {
    val connection = active?.takeIf { it.service.toString() == token } ?: return
    active = null
    connection.close()
  }

  private class Buffer {
    private val data = ByteArray(BUFFER_SIZE)
    private var head = 0
    var size = 0
      private set

    fun append(bytes: ByteArray): Boolean {
      if (bytes.size > data.size - size) return false
      for (byte in bytes) {
        data[(head + size) % data.size] = byte
        size++
      }
      return true
    }

    fun take(count: Int): ByteArray {
      val amount = count.coerceIn(0, size)
      val result = ByteArray(amount)
      for (i in result.indices) result[i] = data[(head + i) % data.size]
      head = (head + amount) % data.size
      size -= amount
      return result
    }
  }

  private class Connection(
    val service: UUID,
    private val characteristic: UUID,
    private val advertiser: BluetoothLeAdvertiser
  ) {
    val incoming = Buffer()
    val outgoing = Buffer()
    var server: BluetoothGattServer? = null
    var peer: BluetoothDevice? = null
    var closed = false
    private var mtu = 23
    private var sentWriteSize = false

    private val advertisement = object : AdvertiseCallback() {
      override fun onStartFailure(errorCode: Int) = synchronized(TaxMateBluetooth) {
        close()
      }
    }

    private val callbacks = object : BluetoothGattServerCallback() {
      override fun onServiceAdded(status: Int, added: BluetoothGattService) {
        synchronized(TaxMateBluetooth) {
          if (closed) return
          if (status != BluetoothGatt.GATT_SUCCESS || added.uuid != service) {
            close()
            return
          }
          try {
            val settings = AdvertiseSettings.Builder()
              .setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY)
              .setConnectable(true)
              .setTimeout(60000)
              .build()
            val data = AdvertiseData.Builder().addServiceUuid(ParcelUuid(service)).build()
            advertiser.startAdvertising(settings, data, advertisement)
          } catch (e: RuntimeException) {
            close()
          }
        }
      }

      override fun onConnectionStateChange(device: BluetoothDevice, status: Int, next: Int) {
        synchronized(TaxMateBluetooth) {
          if (closed) return
          if (status == BluetoothGatt.GATT_SUCCESS && next == BluetoothProfile.STATE_CONNECTED) {
            if (peer == null) {
              peer = device
              runCatching { advertiser.stopAdvertising(advertisement) }
            } else if (peer != device) {
              runCatching { server?.cancelConnection(device) }
            }
          } else if (peer == device) {
            close()
          }
        }
      }

      override fun onMtuChanged(device: BluetoothDevice, value: Int) {
        synchronized(TaxMateBluetooth) {
          if (peer == device) mtu = value.coerceIn(23, 517)
        }
      }

      override fun onCharacteristicReadRequest(
        device: BluetoothDevice, requestId: Int, offset: Int, requested: BluetoothGattCharacteristic
      ) {
        synchronized(TaxMateBluetooth) {
          if (closed || peer != device || requested.uuid != characteristic || offset != 0) {
            respond(device, requestId, BluetoothGatt.GATT_FAILURE, null)
            return
          }
          val capacity = (mtu - 3).coerceAtMost(MAX_CHUNK)
          val result = if (!sentWriteSize) {
            sentWriteSize = true
            byteArrayOf(2, capacity.toByte())
          } else {
            // Keep the answer shorter than MTU - 1 so the central never requests an offset.
            val chunk = outgoing.take(capacity)
            if (chunk.isEmpty()) byteArrayOf(0) else byteArrayOf(1) + chunk
          }
          if (!respond(device, requestId, BluetoothGatt.GATT_SUCCESS, result)) close()
        }
      }

      override fun onCharacteristicWriteRequest(
        device: BluetoothDevice, requestId: Int, requested: BluetoothGattCharacteristic,
        preparedWrite: Boolean, responseNeeded: Boolean, offset: Int, value: ByteArray
      ) {
        synchronized(TaxMateBluetooth) {
          val valid = !closed && responseNeeded && peer == device && requested.uuid == characteristic &&
            !preparedWrite && offset == 0 && value.size in 1..(mtu - 3).coerceAtMost(MAX_CHUNK) && incoming.append(value)
          if (responseNeeded) {
            val status = if (valid) BluetoothGatt.GATT_SUCCESS else BluetoothGatt.GATT_FAILURE
            val sent = respond(device, requestId, status, null)
            if ((!valid || !sent) && peer == device) close()
          }
        }
      }
    }

    private fun respond(device: BluetoothDevice, id: Int, status: Int, bytes: ByteArray?): Boolean =
      runCatching { server?.sendResponse(device, id, status, 0, bytes) == true }.getOrDefault(false)

    fun open(context: Context, manager: BluetoothManager): Boolean {
      server = manager.openGattServer(context, callbacks) ?: return false
      val definition = BluetoothGattService(service, BluetoothGattService.SERVICE_TYPE_PRIMARY)
      definition.addCharacteristic(BluetoothGattCharacteristic(
        characteristic,
        BluetoothGattCharacteristic.PROPERTY_READ or BluetoothGattCharacteristic.PROPERTY_WRITE,
        BluetoothGattCharacteristic.PERMISSION_READ or BluetoothGattCharacteristic.PERMISSION_WRITE
      ))
      return server?.addService(definition) == true
    }

    fun close() {
      if (closed) return
      closed = true
      runCatching { advertiser.stopAdvertising(advertisement) }
      runCatching { peer?.let { server?.cancelConnection(it) } }
      runCatching { server?.close() }
      peer = null
      server = null
    }
  }
}
