<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import {
    annualRemittanceScheduleBindings,
    withholdingPrintFields,
  } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, values } = withholdingPrintFields("frm1604e:");
  export const printBindings: readonly PrintBinding[] = [
    ...blank("txtYear"),
    ...choices("j_id217", { "j_id217:_1": "Y", "j_id217:_2": "N" }, "j_id217:_2"),
    ...values("0", "txtSheets"),
    ...blank("txtTIN1", "txtTIN2", "txtTIN3", "txtBranchCode"),
    { id: "rdoSelect", key: "frm1604e:txtRDOCode" },
    ...blank("txtLineBus", "txtAgentname", "txtTelNum", "txtAddress", "txtZipCode"),
    ...choices("j_id392", { "j_id392:_1": "P", "j_id392:_2": "G" }),
    ...annualRemittanceScheduleBindings("frm1604e:", 1, 12, "BankVal"),
    ...annualRemittanceScheduleBindings("frm1604e:", 2, 12, "BankVal"),
  ];
</script>

<script lang="ts">
  import PrintCheck from "./print-check.svelte";
  import ContinuationPages from "./continuation-pages.svelte";
  import PrintText from "./print-text.svelte";
  import { printMonths } from "#lib/printing/withholding-print-bindings.ts";
  import { createWithholdingPrintModel } from "#lib/printing/withholding-print-model.ts";
  let { values }: { values: Record<string, string> } = $props();
  const model = $derived(
    createWithholdingPrintModel("1604E", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1604E" aria-label="BIR Form 1604E print preview">
  <div class="withholding-print-page-content wh-page-1604e-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-cbc1b88bc8ec" id="wrapper">
      <div id="formPaper">
        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1b5881b34009">
          <tbody><tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9fd6ba440d1b">
                  <tbody><tr>
                      <td class="wh-inline-c94d939e61dc">
                        <p>
                          <img alt="birlogo" class="wh-inline-0c0d8c42d652" height="49" src="/forms/withholding/shared/birflog.gif" width="51"/>
                        </p>
                      </td>
                      <td class="wh-inline-0ce8da9bfb65">
                        <span class="wh-inline-429482632af7">Republika ng Pilipinas
                          <br />Kagawaran ng Pananalapi
                          <br />Kawanihan ng Rentas Internas</span>
                      </td>
                      <td class="wh-inline-a30033456d9a">
                        <span class="wh-inline-1b29e9eb50ae">Annual Information Return of<br />Creditable Income
                          Taxes Withheld
                          <br />(Expanded)/Income Payments
                          <br />Exempt from Withholding Tax</span>
                      </td>
                      <td class="wh-inline-17b28d4523d2">
                        <span class="wh-inline-429482632af7">BIR Form No.<br /></span>
                        <span class="wh-inline-c1d61ad77e0f">1604-E<br /></span>
                        <span class="wh-inline-429482632af7">July 1999 (ENCS)</span>
                      </td></tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-9e6e27e11285">
                  <tbody><tr>
                      <td class="tblFormTd wh-inline-ffad6355f550">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b249b65ed6c9">
                          <tbody><tr>
                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">1</span></td>
                              <td colspan="2"><span class="wh-inline-cb3a2164388b">For the Year (YYYY)
                                  <PrintText {model} id="frm1604e:txtYear" class="wh-source-size-5" maxlength={4} size={5} />
                                </span></td>
                            </tr>
                            <tr>
                              <td> </td>
                              <td> </td>
                              <td> </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                      <td class="tblFormTd wh-inline-c04707c0a500">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6b1932c4f722">
                          <tbody><tr>
                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">2</span></td>
                              <td><span class="wh-inline-cb3a2164388b">Amended Return?</span></td>
                            </tr>
                            <tr>
                              <td> </td>
                              <td>
                                <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669" id="frm1604e:j_id217">
                                  <div class="wh-inline-9284f1c636b2">
                                    <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-8458482088fb">
                                      <tbody>
                                        <tr>
                                          <td><PrintCheck {model} type="radio" id="frm1604e:j_id217:_1" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-766562615de5">Yes</span>
                                          </td>
                                          <td><PrintCheck {model} type="radio" id="frm1604e:j_id217:_2" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-766562615de5">No</span></td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </div>
                                </fieldset>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                      <td class="tblFormTd wh-inline-59418ffcf4c3">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-32eba53b320b">
                          <tbody><tr>
                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">3</span></td>
                              <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached?
                                  <PrintText {model} id="frm1604e:txtSheets" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} />
                                </span></td>
                            </tr>
                            <tr>
                              <td> </td>
                              <td> </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-9e6e27e11285">
                  <tbody><tr>
                      <td class="tblFormTdPart">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b05404bade79">
                          <tbody><tr>
                              <td class="wh-inline-2bf0f868d38c">
                                <span class="wh-inline-4cf6c17959a7">Part I</span></td>
                              <td class="wh-inline-79f7ff9a20ed">
                                <div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-6217d6f49f24">Background Information</span>
                                </div>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1680985f44ba">
                  <tbody><tr>
                      <td class="tblFormTd wh-inline-2df4abdee0e4">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a149c86989da">
                          <tbody><tr>
                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">4</span></td>
                              <td>
                                <span class="wh-inline-cb3a2164388b">TIN </span>
                                <span class="wh-inline-649b1ec8a1ed">
                                  <PrintText {model} id="frm1604e:txtTIN1" class="wh-source-size-2" maxlength={3} size={2} />
                                  <PrintText {model} id="frm1604e:txtTIN2" class="wh-source-size-2" maxlength={3} size={2} />
                                  <PrintText {model} id="frm1604e:txtTIN3" class="wh-source-size-2" maxlength={3} size={2} />
                                  <PrintText {model} id="frm1604e:txtBranchCode" class="wh-source-size-2" maxlength={5} size={2} />
                                </span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                      <td class="tblFormTd wh-inline-f02102619173">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-849e332af008">
                          <tbody><tr>
                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">5</span><span class="wh-inline-cb3a2164388b">RDO Code
                                </span></td>
                              <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                      <td class="tblFormTd wh-inline-96aeab21d198">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-146def55903f">
                          <tbody><tr>
                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">6</span></td>
                              <td>
                                <span class="wh-inline-cb3a2164388b">Line of Business/Occupation
                                </span>
                                <span class="wh-inline-649b1ec8a1ed">
                                  <PrintText {model} id="frm1604e:txtLineBus" class="wh-source-size-18" maxlength={30} size={18} />
                                </span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-9e6e27e11285">
                  <tbody><tr>
                      <td class="tblFormTd wh-inline-07e9e7946b51">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-cf5446e35260">
                          <tbody><tr>
                              <td class="wh-inline-8ee9b0356bbd">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-30c5f0af3e11">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">7</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">Withholding Agent's Name (Last Name,
                                          First Name, Middle Name for
                                          Individuals) /</span><span class="wh-inline-cb3a2164388b">(Registered Name for Non-Individuals)</span></td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                            <tr>
                              <td>
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-30c5f0af3e11">
                                  <tbody><tr>
                                      <td class="wh-inline-6b6ee2d44756"> </td>
                                      <td><PrintText {model} id="frm1604e:txtAgentname" class="wh-source-size-70" maxlength={70} size={70} /></td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                      <td class="tblFormTd wh-inline-a51f03ea11ec">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-48c03eb58323">
                          <tbody><tr>
                              <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">8</span><span class="wh-inline-cb3a2164388b">Telephone Number</span></td>
                            </tr>
                            <tr>
                              <td>
                                <div class="wh-inline-a30033456d9a">
                                  <PrintText {model} id="frm1604e:txtTelNum" class="wh-source-size-15" maxlength={20} size={15} />
                                </div>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-9e6e27e11285">
                  <tbody><tr>
                      <td class="tblFormTd wh-inline-07e9e7946b51">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-30c5f0af3e11">
                          <tbody><tr>
                              <td>
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-30c5f0af3e11">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">9</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">Registered Address</span></td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                            <tr>
                              <td>
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-30c5f0af3e11">
                                  <tbody><tr>
                                      <td class="wh-inline-6b6ee2d44756"> </td>
                                      <td><PrintText {model} id="frm1604e:txtAddress" class="wh-source-size-70" maxlength={70} size={70} /></td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                      <td class="tblFormTd wh-inline-7070595f4fee">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-48c03eb58323">
                          <tbody><tr>
                              <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">10</span><span class="wh-inline-cb3a2164388b">Zip Code</span></td>
                            </tr>
                            <tr>
                              <td>
                                <div class="wh-inline-a30033456d9a">
                                  <PrintText {model} id="frm1604e:txtZipCode" class="wh-source-size-12" maxlength={12} size={12} />
                                </div>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td class="tblFormTd wh-inline-994c72c8fbc4" colspan="2">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-30d3c892e270">
                          <tbody><tr>
                              <td class="wh-inline-f969c88ca4eb"><span class="wh-inline-4cf6c17959a7">11</span><span class="wh-inline-cb3a2164388b"><span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span>
                                </span></td>
                              <td class="wh-inline-eac56c61eed0"><table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-66529426f6dc">
                                  <tbody>
                                    <tr>
                                      <td>
                                        <PrintCheck {model} type="radio" id="frm1604e:j_id392:_1" />
                                        <span class="iceSelOneRb fieldText1 wh-inline-766562615de5">Private</span>
                                      </td>
                                      <td>
                                        <PrintCheck {model} type="radio" id="frm1604e:j_id392:_2" />
                                        <span class="iceSelOneRb fieldText1 wh-inline-766562615de5">Government</span>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-9e6e27e11285">
                  <tbody><tr>
                      <td class="tblFormTdPart">
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b05404bade79">
                          <tbody><tr>
                              <td class="wh-inline-36fe9f8cef2e">
                                <span class="wh-inline-4cf6c17959a7">Part II</span></td>
                              <td class="wh-inline-574b29391e25">
                                <div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-6217d6f49f24">S u m m a r y   o f   R e m i t t a n c e s</span>
                                </div>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td class="tblFormTdPart"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b05404bade79">
                          <tbody><tr>
                              <td class="wh-inline-36fe9f8cef2e">
                                <span class="wh-inline-4cf6c17959a7">Schedule 1</span></td>
                              <td class="wh-inline-574b29391e25"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000"><span class="wh-inline-6d319e71fe1f"><b>R e m i t t a n c e   p e r   B I R   F
                                        o r m   N o.   1 6 0 1 - E</b></span></span>
                                </div></td>
                            </tr>
                          </tbody>
                        </table></td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-9e6e27e11285">
                  <tbody><tr>
                      <td class="tblFormTd"><table border="1" class="wh-inline-353f360a3623">
                          <tbody><tr>
                              <td class="wh-inline-4bc235e6d563"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">MONTH</span>
                                </div></td>
                              <td class="wh-inline-2f9cd0755df3"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">DATE OF REMITTANCE</span>
                                </div></td>
                              <td class="wh-inline-15caf1ba644a"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">NAME OF BANK/BANK CODE/ROR NO., IF ANY</span>
                                </div></td>
                              <td class="wh-inline-d6ca16ed26bf"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">TAXES WITHHELD</span>
                                </div></td>
                              <td class="wh-inline-5a4014812554"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">PENALTIES</span>
                                </div></td>
                              <td class="wh-inline-e2af424c11b9"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">TOTAL AMOUNT REMITTED</span>
                                </div></td>
                            </tr>
                            <tr>
                              <td><span class="wh-inline-649b1ec8a1ed">JAN</span></td>
                              <td>
                                <div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604e:txtSched1Date1" class="iceInpTxt wh-inline-d0eea9826f11 wh-source-size-14" maxlength={10} size={14} />
                                  </span>
                                </div>
                              </td>
                              <td>
                                <div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604e:txtSched1BankVal1" class="iceInpTxt wh-source-size-14" maxlength={50} size={14} />
                                  </span>
                                </div>
                              </td>
                              <td>
                                <div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604e:txtSched1TaxWheld1" class="iceInpTxt wh-inline-db29f9001e5d wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div>
                              </td>
                              <td>
                                <div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604e:txtSched1Pen1" class="iceInpTxt wh-inline-db29f9001e5d wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div>
                              </td>
                              <td>
                                <div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604e:txtSched1TotalAmt1" class="iceInpTxt-dis wh-inline-5f43e624bc78 wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div>
                              </td>
                            </tr>
                            {#each [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as row (row)}
                              <tr>
                                <td><span class="wh-inline-649b1ec8a1ed">{printMonths[row - 1]}</span></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604e:txtSched1Date{row}" class="iceInpTxt wh-inline-d0eea9826f11 wh-source-size-14" maxlength={10} size={14} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604e:txtSched1BankVal{row}" class="iceInpTxt wh-source-size-14" maxlength={50} size={14} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604e:txtSched1TaxWheld{row}" class="iceInpTxt wh-inline-db29f9001e5d wh-source-size-19" maxlength={25} size={19} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604e:txtSched1Pen{row}" class="iceInpTxt wh-inline-db29f9001e5d wh-source-size-19" maxlength={25} size={19} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604e:txtSched1TotalAmt{row}" class="iceInpTxt-dis wh-inline-5f43e624bc78 wh-source-size-19" maxlength={25} size={19} />
                                    </span>
                                  </div></td>
                              </tr>
                            {/each}
                            <tr>
                              <td><span class="wh-inline-649b1ec8a1ed">TOTAL</span></td>
                              <td><div class="wh-inline-a30033456d9a"></div></td>
                              <td><div class="wh-inline-a30033456d9a"></div></td>
                              <td><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-af4c02c82700">
                                    <PrintText {model} id="frm1604e:txtSched1TaxWheldTotal" class="iceInpTxt-dis wh-inline-5f43e624bc78 wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div></td>
                              <td><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604e:txtSched1PenTotal" class="iceInpTxt-dis wh-inline-7ea233e8bf90 wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div></td>
                              <td><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604e:txtSched1Total" class="iceInpTxt-dis wh-inline-5f43e624bc78 wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div></td>
                            </tr>
                          </tbody>
                        </table></td>
                    </tr>
                    <tr>
                      <td class="tblFormTd"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b05404bade79">
                          <tbody><tr>
                              <td class="wh-inline-36fe9f8cef2e">
                                <span class="wh-inline-4cf6c17959a7">Schedule 2</span></td>
                              <td class="wh-inline-574b29391e25"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000"><span class="wh-inline-97f71f169000"><span class="wh-inline-6d319e71fe1f"><b>R e m i t t a n c e   p e r   B I R  
                                          F o r m   N o.   1 6 0 6</b></span></span></span>
                                </div></td>
                            </tr>
                          </tbody>
                        </table></td>
                    </tr>
                    <tr>
                      <td class="tblFormTd"><table border="1" class="wh-inline-353f360a3623">
                          <tbody><tr>
                              <td class="wh-inline-4bc235e6d563"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">MONTH</span>
                                </div></td>
                              <td class="wh-inline-2f9cd0755df3"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">DATE OF REMITTANCE</span>
                                </div></td>
                              <td class="wh-inline-15caf1ba644a"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">NAME OF BANK/BANK CODE/ROR NO., IF ANY</span>
                                </div></td>
                              <td class="wh-inline-d6ca16ed26bf"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">TAXES WITHHELD</span>
                                </div></td>
                              <td class="wh-inline-5a4014812554"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">PENALTIES</span>
                                </div></td>
                              <td class="wh-inline-e2af424c11b9"><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">TOTAL AMOUNT REMITTED</span>
                                </div></td>
                            </tr>
                            {#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as row (row)}
                              <tr>
                                <td><span class="wh-inline-649b1ec8a1ed">{printMonths[row - 1]}</span></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604e:txtSched2Date{row}" class="iceInpTxt wh-inline-d0eea9826f11 wh-source-size-14" maxlength={10} size={14} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604e:txtSched2BankVal{row}" class="iceInpTxt wh-source-size-14" maxlength={50} size={14} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604e:txtSched2TaxWheld{row}" class="iceInpTxt wh-inline-db29f9001e5d wh-source-size-19" maxlength={25} size={19} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604e:txtSched2Pen{row}" class="iceInpTxt wh-inline-db29f9001e5d wh-source-size-19" maxlength={25} size={19} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604e:txtSched2TotalAmt{row}" class="iceInpTxt-dis wh-inline-5f43e624bc78 wh-source-size-19" maxlength={25} size={19} />
                                    </span>
                                  </div></td>
                              </tr>
                            {/each}
                            <tr>
                              <td><span class="wh-inline-649b1ec8a1ed">TOTAL</span></td>
                              <td><div class="wh-inline-a30033456d9a"></div></td>
                              <td><div class="wh-inline-a30033456d9a"></div></td>
                              <td><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-af4c02c82700">
                                    <PrintText {model} id="frm1604e:txtSched2TaxWheldTotal" class="iceInpTxt-dis wh-inline-5f43e624bc78 wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div></td>
                              <td><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604e:txtSched2PenTotal" class="iceInpTxt-dis wh-inline-7ea233e8bf90 wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div></td>
                              <td><div class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604e:txtSched2Total" class="iceInpTxt-dis wh-inline-5f43e624bc78 wh-source-size-19" maxlength={25} size={19} />
                                  </span>
                                </div></td>
                            </tr>
                          </tbody>
                        </table></td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
            <tr>
              <td>
                <div class="imgClass wh-inline-8d29b33adb02">
                  <br />
                  <table data-print-section-divider="3" class="wh-inline-4e708ced7dae">
                    <colgroup><col class="wh-inline-69652284d042" />
                      <col class="wh-inline-69652284d042" />
                      <col class="wh-inline-f99c236f78b6" />
                    </colgroup><tbody><tr>
                        <td class="wh-inline-73554c7a4248" colspan="2">
                          I declare, under the penalties of perjury, that this
                          return has been made in good faith, verified by me,
                          and to the
                          <br /> best of my knowledge and belief, is true and
                          correct, pursuant to the provisions of the National
                          Internal Revenue Code,
                          <br />as amended, and the regulations issued under
                          authority thereof.
                          <br />
                        </td>
                        <td class="wh-inline-02c6c5e8e0da">Stamp of Receiving Office
                          <br />and Date of Receipt
                          <br />
                          <br />
                        </td>
                      </tr>
                      <tr>
                        <td><b>12</b>_____________________________________________
                          <br />Taxpayer/Authorized Agent Signature over Printed
                          Name
                          <br />
                        </td>
                        <td><b>13</b>_______________________________
                          <br />Title/Position of Signatory
                          <br />
                        </td>
                        <td class="wh-inline-02c6c5e8e0da">
                          <br />
                          <br />
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
  <ContinuationPages code="1604E" {model} />
</article>
