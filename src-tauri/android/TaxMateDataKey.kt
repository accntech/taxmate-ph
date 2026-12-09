package ph.taxmate.desktop

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.annotation.Keep
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Native-only bridge. The wrapping keys stay in Android Keystore. */
@Keep
object TaxMateDataKey {
  private const val provider = "AndroidKeyStore"
  private const val transformation = "AES/GCM/NoPadding"
  private const val prefix = "ph.taxmate.sqlite."
  private fun store() = KeyStore.getInstance(provider).apply { load(null) }

  @JvmStatic
  fun install(dataKey: ByteArray): String {
    require(dataKey.size == 32)
    val id = UUID.randomUUID().toString()
    val alias = prefix + id
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, provider)
    generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build())
    val wrappingKey = generator.generateKey()
    try {
      val cipher = Cipher.getInstance(transformation)
      cipher.init(Cipher.ENCRYPT_MODE, wrappingKey)
      cipher.updateAAD(alias.toByteArray(Charsets.UTF_8))
      val ciphertext = cipher.doFinal(dataKey)
      val envelope = "tm1." + id + "." + Base64.encodeToString(cipher.iv + ciphertext, Base64.NO_WRAP)
      val verified = read(envelope)
      try {
        check(dataKey.contentEquals(verified))
      } finally {
        verified.fill(0)
      }
      return envelope
    } catch (failure: Exception) {
      store().deleteEntry(alias)
      throw failure
    }
  }

  @JvmStatic
  fun read(envelope: String): ByteArray {
    require(envelope.length == 121)
    val parts = envelope.split('.')
    require(parts.size == 3 && parts[0] == "tm1")
    val id = UUID.fromString(parts[1]).toString()
    require(id == parts[1])
    val alias = prefix + id
    val sealed = Base64.decode(parts[2], Base64.NO_WRAP)
    require(sealed.size == 60)
    val key = store().getKey(alias, null) as? SecretKey ?: error("TaxMate wrapping key unavailable")
    val cipher = Cipher.getInstance(transformation)
    cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, 0, 12))
    cipher.updateAAD(alias.toByteArray(Charsets.UTF_8))
    return cipher.doFinal(sealed, 12, sealed.size - 12)
  }
}
