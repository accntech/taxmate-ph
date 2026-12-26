<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import {
    labeledPrintMonths,
    withholdingPrintFields,
  } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, select, values, zeroAmounts } = withholdingPrintFields("frm1601E:");
  export const printBindings: readonly PrintBinding[] = [
    select("j_id201", "", labeledPrintMonths),
    ...blank("txtYear"),
    ...choices("j_id217", { "j_id217:_1": "Y", "j_id217:_2": "N" }, "j_id217:_2"),
    ...values("0", "txtSheets"),
    ...choices("j_id252", { "j_id252:_1": "Y", "j_id252:_2": "N" }),
    ...blank("txtTIN1", "txtTIN2", "txtTIN3", "txtBranchCode"),
    { id: "rdoSelect", key: "frm1601E:txtRDOCode" },
    ...blank("txtLineBus", "txtTaxpayerName", "txtTelNum", "txtAddress", "txtZipCode"),
    ...choices("j_id392", { "j_id392:_1": "P", "j_id392:_2": "G" }),
    ...choices("j_id398", { "j_id398:_1": "Y", "j_id398:_2": "N" }, "j_id398:_2"),
    select("j_id402", "", { "1": "Special Law", "": "-" }),
    ...zeroAmounts(
      "txtTax14", "txtTax15A", "txtTax15B", "txtTax15C", "txtTax16", "txtTax17A", "txtTax17B",
      "txtTax17C", "txtTax17D", "txtTax18",
    ),
  ];
</script>

<script lang="ts">
  import PrintCheck from "./print-check.svelte";
  import ContinuationPages from "./continuation-pages.svelte";
  import PrintText from "./print-text.svelte";
  import { createWithholdingPrintModel } from "#lib/printing/withholding-print-model.ts";
  let { values }: { values: Record<string, string> } = $props();
  const model = $derived(
    createWithholdingPrintModel("1601E", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1601E" aria-label="BIR Form 1601E print preview">
  <div class="withholding-print-page-content wh-page-1601e-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-b38870ecbc94" id="wrapper">
      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-75e3d8d2c7d5">
        <tbody><tr><td>
              <div id="formPaper">
                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-5c60ab4be580">
                  <tbody><tr>
                      <td>
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6c82b0893f63">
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
                              <td class="wh-inline-e3d8c3c0e17b">
                                <span class="wh-inline-aec978eca301">Monthly Remittance Return
                                  <br />of Creditable Income Taxes
                                  <br />Withheld (Expanded)</span>
                              </td>
                              <td class="wh-inline-17b28d4523d2">
                                <span class="wh-inline-429482632af7">BIR Form No.<br /></span>
                                <span class="wh-inline-c1d61ad77e0f">1601-E<br /></span>
                                <span class="wh-inline-429482632af7">September 2007 (ENCS)</span>
                              </td></tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-c41245a21ae5">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-159312b54293">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">1</span></td>
                                      <td colspan="2"><span class="wh-inline-cb3a2164388b">For the Month (MM/YYYY)</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td colspan="2">
                                        <span aria-label="j_id201" class="iceSelOneMnu fieldSelect1 labels wh-print-select" data-field-id="frm1601E:j_id201" data-print-control="select" id="frm1601E:j_id201">{model.text["frm1601E:j_id201"] ?? ""}</span>
                                        <PrintText {model} id="frm1601E:txtYear" class="wh-source-size-4" maxlength={4} size={4} />
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-5fce8bee3551">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-d91500b90e56">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">2</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">Amended Return?</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td>
                                        <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669" id="frm1601E:j_id217">
                                          <div class="wh-inline-5c8a2699196f">
                                            <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-93a0742b428e">
                                              <tbody>
                                                <tr>
                                                  <td><PrintCheck {model} type="radio" id="frm1601E:j_id217:_1" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-534e2278e92c">Yes</span>
                                                  </td>
                                                  <td><PrintCheck {model} type="radio" id="frm1601E:j_id217:_2" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-534e2278e92c">No</span></td>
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
                              <td class="tblFormTd wh-inline-3eaf4f0a1ce1">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-7b135d092a30">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">3</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached?</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td><PrintText {model} id="frm1601E:txtSheets" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} /></td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-007fa36b2cdf">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-c388eda3e448">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">4</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">Any Taxes Withheld?</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td>
                                        <fieldset class="iceSelOneRb fieldText1 wh-inline-3276beb56669" id="frm1601E:j_id252">
                                          <div class="wh-inline-5c8a2699196f">
                                            <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-bcad206ef63f">
                                              <tbody>
                                                <tr>
                                                  <td><PrintCheck {model} type="radio" id="frm1601E:j_id252:_1" /><span class="wh-inline-534e2278e92c">Yes</span>
                                                  </td>
                                                  <td><PrintCheck {model} type="radio" id="frm1601E:j_id252:_2" /><span class="wh-inline-534e2278e92c">No</span></td>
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
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTdPart">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-4f505b340f0a">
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-aa10a2275bb2">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-396f8f20b50d">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">5</span></td>
                                      <td>
                                        <span class="wh-inline-cb3a2164388b">TIN
                                        </span>
                                        <span class="wh-inline-649b1ec8a1ed">
                                          <PrintText {model} id="frm1601E:txtTIN1" class="wh-source-size-2" maxlength={3} size={2} />
                                          <PrintText {model} id="frm1601E:txtTIN2" class="wh-source-size-2" maxlength={3} size={2} />
                                          <PrintText {model} id="frm1601E:txtTIN3" class="wh-source-size-2" maxlength={3} size={2} />
                                          <PrintText {model} id="frm1601E:txtBranchCode" class="wh-source-size-2" maxlength={5} size={2} />
                                        </span>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-1dd506c15bc6">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9e128d4bcca7">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">6</span><span class="wh-inline-cb3a2164388b">RDO Code
                                        </span></td>
                                      <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-d59f33637537">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-4ddc26590042">
                                  <tbody><tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">7</span></td>
                                      <td>
                                        <span class="wh-inline-cb3a2164388b">Line of Business/Occupation
                                        </span>
                                        <span class="wh-inline-649b1ec8a1ed">
                                          <PrintText {model} id="frm1601E:txtLineBus" class="iceInpTxt-dis disabled-dis wh-source-size-35" maxlength={60} size={35} />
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-b5bfcb1cc47d">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1f874c622f9a">
                                  <tbody><tr>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1f874c622f9a">
                                          <tbody><tr>
                                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">8</span></td>
                                              <td><span class="wh-inline-cb3a2164388b">Withholding Agent's Name
                                                  (Last Name, First Name, Middle
                                                  Name for Individuals)
                                                  /(Registered Name for
                                                  Non-Individuals)</span></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1f874c622f9a">
                                          <tbody><tr>
                                              <td class="wh-inline-6b6ee2d44756">
                                              </td>
                                              <td><PrintText {model} id="frm1601E:txtTaxpayerName" class="wh-source-size-70" maxlength={50} size={70} /></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-b41f9158b2dd">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-104585876044">
                                  <tbody><tr>
                                      <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">9</span><span class="wh-inline-cb3a2164388b">Telephone Number</span></td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <div class="wh-inline-a30033456d9a">
                                          <PrintText {model} id="frm1601E:txtTelNum" class="iceInpTxt-dis disabled-dis wh-source-size-15" maxlength={20} size={15} />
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-0f512c429668">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-43d473076878">
                                  <tbody><tr>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-43d473076878">
                                          <tbody><tr>
                                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">10</span></td>
                                              <td><span class="wh-inline-cb3a2164388b">Registered Address</span></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-43d473076878">
                                          <tbody><tr>
                                              <td class="wh-inline-6b6ee2d44756">
                                              </td>
                                              <td><PrintText {model} id="frm1601E:txtAddress" class="iceInpTxt-dis disabled-dis wh-source-size-120" maxlength={150} size={120} /></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-50d96ba3188d">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a481b3c71127">
                                  <tbody><tr>
                                      <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">11</span><span class="wh-inline-cb3a2164388b">Zip Code</span></td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <div class="wh-inline-a30033456d9a">
                                          <PrintText {model} id="frm1601E:txtZipCode" class="wh-source-size-2" maxlength={12} size={2} />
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-40fd67592ae4">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-da0ceb3d95b7">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-704508775a37">
                                  <tbody><tr>
                                      <td class="wh-inline-457aefb99927"><span class="wh-inline-4cf6c17959a7">12</span><span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span></td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <div class="wh-inline-a30033456d9a">
                                          <fieldset class="iceSelOneRb fieldText1 wh-inline-4dffa5c2f8e5" id="frm1601E:j_id392">
                                            <div class="wh-inline-9284f1c636b2">
                                              <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-b63aacdca7b1">
                                                <tbody>
                                                  <tr>
                                                    <td><PrintCheck {model} type="radio" id="frm1601E:j_id392:_1" /><span class="iceSelOneRb fieldText1 wh-inline-df8bcce4c703">Private</span>
                                                    </td>
                                                    <td><PrintCheck {model} type="radio" id="frm1601E:j_id392:_2" /><span class="iceSelOneRb fieldText1 wh-inline-df8bcce4c703">Government</span></td>
                                                  </tr>
                                                </tbody>
                                              </table>
                                            </div>
                                          </fieldset>
                                        </div>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-b1a9858a2f23">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b18160fe6d66">
                                  <tbody><tr>
                                      <td class="wh-inline-6ebe5801530e"><span class="wh-inline-4cf6c17959a7">13</span><span class="wh-inline-cb3a2164388b">Are there payees availing of tax
                                          relief under Special Law or
                                          International Tax Treaty?</span></td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <span class="wh-inline-429482632af7">
                                          <div class="wh-inline-a30033456d9a">
                                            <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-ce3c0fe903e0" id="frm1601E:j_id398">
                                              <div class="wh-inline-5c8a2699196f">
                                                <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-46d4f2462766">
                                                  <tbody>
                                                    <tr>
                                                      <td><PrintCheck {model} type="radio" id="frm1601E:j_id398:_1" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-766562615de5">Yes</span>
                                                      </td>
                                                      <td><PrintCheck {model} type="radio" id="frm1601E:j_id398:_2" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-766562615de5">No</span></td>
                                                    </tr>
                                                  </tbody>
                                                </table>
                                              </div>
                                            </fieldset>
                                          </div>
                                          <div class="wh-inline-9126384fe65b">
                                            <span class="iceOutLbl fieldLabel1" id="frm1601E:j_id401">If yes, specify</span>
                                            <span aria-label="j_id402" class="labels wh-print-select wh-inline-9d10a8435a5a" data-field-id="frm1601E:j_id402" data-print-control="select" id="frm1601E:j_id402">{model.text["frm1601E:j_id402"] ?? ""}</span>
                                          </div>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-3709648fafb2">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-07018d192b89">
                                  <tbody><tr>
                                      <td class="wh-inline-605548cec216">
                                        <span class="wh-inline-4cf6c17959a7">Part II</span></td>
                                      <td class="wh-inline-605548cec216">
                                        <span class="wh-inline-03a84e47fc53">Computation of Tax</span></td>
                                      <td><a id="btnAddATCPartII">ATC </a> </td>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-3709648fafb2">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-355e0fa9c5b8" id="tblPartIIComputeTax">
                                  <thead>
                                    <tr>
                                      <td class="wh-inline-683ec4bd13f5"><span class="wh-inline-dd2eceacf41a">NATURE OF INCOME PAYMENT</span></td>
                                      <td class="wh-inline-be93aa044c2c"><span class="wh-inline-dd2eceacf41a">ATC</span></td>
                                      <td class="wh-inline-4db315f9cbed"><span class="wh-inline-dd2eceacf41a">TAX BASE</span></td>
                                      <td class="wh-inline-8f448794e90d"><span class="wh-inline-dd2eceacf41a">TAX RATE</span></td>
                                      <td class="wh-inline-4db315f9cbed"><span class="wh-inline-dd2eceacf41a">TAX REQUIRED TO <br /> BE WITHHELD</span></td>
                                    </tr>
                                  </thead>
                                  <tbody id="tbodyComputeTax">{#each model.atcRows as row, index (row.id)}<tr><td class="wh-atc-description">{row.description}</td>{#each row.cells as cell, cellIndex (cell.id)}<td><input type="text" readonly aria-label={cell.id} class={["wh-inline-9f5361787a63", "wh-inline-5f326564a568 wh-source-size-17", "wh-inline-187d147c4b71", "wh-inline-5f326564a568 wh-source-size-17"][cellIndex]} size={[20, 17, 20, 17][cellIndex]} data-print-control="text" data-print-value data-field-id={cell.id} id={cell.id} value={cell.value} />{#if cellIndex === 2}%{/if}</td>{/each}</tr>{/each}</tbody>
                                </table>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0648bc6d8751">
                          <tbody><tr>
                              <td class="tblFormTd">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-5bdbad96a4d2">
                                  <tbody><tr>
                                      <td class="wh-inline-3ef6362bb4b4"><span class="wh-inline-4cf6c17959a7">14</span></td>
                                      <td class="wh-inline-459a00a42ce1"><span class="wh-inline-cb3a2164388b">
                                          Total Tax Required to be Withheld and
                                          Remitted
                                        </span></td>
                                      <td class="wh-inline-278d050dde50">
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td class="wh-inline-cb6f46a059ec"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-45510ee8664e">
                                          <tbody><tr>
                                              <td class="wh-inline-a23372185fc8"><span class="wh-inline-15663751d502"><span class="wh-inline-4cf6c17959a7">
                                                    14</span>
                                                </span></td>
                                              <td><span class="wh-inline-cb3a2164388b">
                                                  <PrintText {model} id="frm1601E:txtTax14" class="wh-inline-80ec55322565 wh-source-size-20" maxlength={25} size={20} />
                                                </span><span class="wh-inline-649b1ec8a1ed">
                                                </span>
                                              </td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-4cf6c17959a7">15</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">
                                        </span><span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Less: Tax Credits/Payments</span></span></td>
                                      <td>
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td> </td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td><span class="wh-inline-4cf6c17959a7">15A</span><span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Tax Remitted in Return Previously
                                            Filed, if this is an amended return</span></span></td>
                                      <td>
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-45510ee8664e">
                                          <tbody><tr>
                                              <td class="wh-inline-a23372185fc8"><span class="wh-inline-15663751d502"><span class="wh-inline-4cf6c17959a7">
                                                    15A</span>
                                                </span></td>
                                              <td><span class="wh-inline-cb3a2164388b">
                                                  <PrintText {model} id="frm1601E:txtTax15A" class="wh-inline-80ec55322565 wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                                <span class="wh-inline-649b1ec8a1ed">
                                                </span>
                                              </td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td><span class="wh-inline-4cf6c17959a7">15B</span><span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Advance Payments Made (please
                                            attach proof of payment - BIR Form
                                            No. 0605)</span></span></td>
                                      <td>
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-45510ee8664e">
                                          <tbody><tr>
                                              <td class="wh-inline-a23372185fc8"><span class="wh-inline-15663751d502"><span class="wh-inline-4cf6c17959a7">
                                                    15B</span>
                                                </span></td>
                                              <td><span class="wh-inline-cb3a2164388b">
                                                  <PrintText {model} id="frm1601E:txtTax15B" class="wh-inline-80ec55322565 wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                                <span class="wh-inline-649b1ec8a1ed">
                                                </span>
                                              </td>
                                            </tr>
                                          </tbody>
                                        </table></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td><span class="wh-inline-4cf6c17959a7">15C</span><span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Total Tax Credits/Payments (Sum of
                                            Items 15A and 15B)</span></span></td>
                                      <td>
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-45510ee8664e">
                                          <tbody><tr>
                                              <td class="wh-inline-a23372185fc8"><span class="wh-inline-15663751d502"><span class="wh-inline-4cf6c17959a7">
                                                    15C</span>
                                                </span></td>
                                              <td><span class="wh-inline-cb3a2164388b">
                                                  <PrintText {model} id="frm1601E:txtTax15C" class="wh-inline-80ec55322565 wh-source-size-20" maxlength={15} size={20} />
                                                </span>
                                                <span class="wh-inline-649b1ec8a1ed">
                                                </span>
                                              </td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-4cf6c17959a7">16</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">
                                        </span><span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Tax Still Due/(Overremittance)
                                          </span><span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">
                                              (Item 14 less Item 15C)</span></span></span></td>
                                      <td>
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-45510ee8664e">
                                          <tbody><tr>
                                              <td class="wh-inline-a23372185fc8"><span class="wh-inline-15663751d502"><span class="wh-inline-4cf6c17959a7">
                                                    16</span>
                                                </span></td>
                                              <td><span class="wh-inline-cb3a2164388b">
                                                  <PrintText {model} id="frm1601E:txtTax16" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                                <span class="wh-inline-649b1ec8a1ed">
                                                </span>
                                              </td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-4cf6c17959a7">17</span></td>
                                      <td colspan="2"><span class="wh-inline-cb3a2164388b">
                                          Add: Penalties</span></td>
                                      <td> </td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td colspan="2">
                                        <table class="wh-inline-3b16ed7872bb">
                                          <tbody>
                                            <tr>
                                              <td class="wh-inline-e8d6739fc4b5"><span class="wh-inline-429482632af7">Surcharge</span></td>
                                              <td class="wh-inline-f7c8874e989f"><span class="wh-inline-429482632af7">Interest</span></td>
                                              <td class="wh-inline-84a3bc4a33d3"><span class="wh-inline-429482632af7">Compromise</span></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                      <td> </td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td colspan="2">
                                        <table class="wh-inline-28461531652f">
                                          <tbody>
                                            <tr>
                                              <td class="wh-inline-bae72bc39f43">
                                                <span class="wh-inline-649b1ec8a1ed"><b>17A</b>
                                                  <PrintText {model} id="frm1601E:txtTax17A" class="wh-inline-80ec55322565 wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                              </td>
                                              <td class="wh-inline-bae72bc39f43">
                                                <span class="wh-inline-649b1ec8a1ed"><b>17B</b>
                                                  <PrintText {model} id="frm1601E:txtTax17B" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                              </td>
                                              <td class="wh-inline-0541bb58118f">
                                                <span class="wh-inline-649b1ec8a1ed"><b>17C</b>
                                                  <PrintText {model} id="frm1601E:txtTax17C" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                              </td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                      <td>
                                        <div class="spacePadder">
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-45510ee8664e">
                                            <tbody><tr>
                                                <td class="wh-inline-a23372185fc8"><span class="wh-inline-15663751d502"><span class="wh-inline-4cf6c17959a7">
                                                      <span class="wh-inline-4cf6c17959a7">17D</span></span>
                                                  </span></td>
                                                <td><span class="wh-inline-cb3a2164388b">
                                                    <PrintText {model} id="frm1601E:txtTax17D" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} />
                                                  </span>
                                                  <span class="wh-inline-649b1ec8a1ed">
                                                  </span>
                                                </td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </div>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-4cf6c17959a7">18</span></td>
                                      <td colspan="2"><span class="wh-inline-cb3a2164388b">
                                        </span><span class="wh-inline-429482632af7">Total Amount Still
                                          Due/(Overremittance) (Sum of Items 16
                                          &amp; 17D)</span></td>
                                      <td>
                                        <div class="spacePadder">
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-45510ee8664e">
                                            <tbody><tr>
                                                <td class="wh-inline-a23372185fc8"><span class="wh-inline-15663751d502"><span class="wh-inline-4cf6c17959a7">
                                                      <span class="wh-inline-4cf6c17959a7">18</span></span>
                                                  </span></td>
                                                <td><span class="wh-inline-cb3a2164388b">
                                                    <PrintText {model} id="frm1601E:txtTax18" class="iceInpTxt-dis wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} />
                                                  </span>
                                                  <span class="wh-inline-649b1ec8a1ed">
                                                  </span>
                                                </td>
                                              </tr>
                                            </tbody>
                                          </table>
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
                        <div class="imgClass wh-inline-16749982e556">
                          <table class="wh-inline-cf4c0d3e4bca">
                            <colgroup><col class="wh-inline-73f83b4aa463" />
                              <col class="wh-inline-73f83b4aa463" />
                              <col class="wh-inline-73f83b4aa463" />
                              <col class="wh-inline-73f83b4aa463" />
                              <col class="wh-inline-1a5329f85423" />
                            </colgroup><tbody><tr>
                                <td colspan="5">We declare, under the penalties of perjury,
                                  that this return has been made in good faith,
                                  verified by me/us, and to the best of my/our
                                  knowledge, and
                                  <br /> belief, is true and correct, pursuant
                                  to the provisions of the National Internal
                                  Revenue Code, as amended, and the regulations
                                  issued under authority thereof.
                                  <br />
                                </td>
                              </tr>
                              <tr>
                                <td colspan="4"><b>19</b>_____________________________________________________________________
                                  <br />President/Vice President/Principal
                                  Officer/Accredited Tax Agent/
                                  <br />Authorized Representative/Taxpayer
                                  <br />(Signature Over Printed Name)</td>
                                <td><b>20</b>_____________________________
                                  <br />Treasurer/Assistant Treasurer
                                  <br />(Signature Over Printed Name)
                                  <br />
                                </td>
                              </tr>
                              <tr>
                                <td colspan="2">____________________________________
                                  <br />Title/Position of Signatory
                                  <br />
                                </td>
                                <td colspan="2">____________________________________
                                  <br />TIN of Signatory
                                  <br />
                                </td>
                                <td>______________________________
                                  <br />Title/Position of Signatory
                                  <br />
                                </td>
                              </tr>
                              <tr>
                                <td colspan="2">______________________________________
                                  <br />Tax Agent Acc. No./ Atty's Roll No. (If
                                  Applicable)</td>
                                <td>______________
                                  <br />Date of Issuance</td>
                                <td>______________
                                  <br />Date of Expiry</td>
                                <td>______________________________
                                  <br />TIN of Signatory</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        <div class="imgClass wh-inline-16749982e556">
                          <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" id="frm1601E:jurat" src="/forms/withholding/1601-e/1601E_new.jpg" width="830"/>
                        </div>
                        <div class="imgClass wh-inline-16749982e556">
                          <table class="wh-inline-9bdcb5cfc112">
                            <tbody><tr>
                                <td>Machine Validation/Revenue Official Receipt
                                  Details (If not filed with an Authorized Agent
                                  Bank)<br /><br /><br /><br /><br /></td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </td>
            <td class="wh-inline-3709648fafb2"><img alt="BIR form identifying mark" id="frm1601E:bcsImg" src="/forms/withholding/shared/BCS.jpg"/></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <ContinuationPages code="1601E" {model} />
</article>
