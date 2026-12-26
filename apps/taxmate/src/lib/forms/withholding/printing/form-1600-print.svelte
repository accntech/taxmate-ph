<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import {
    labeledPrintMonths,
    printBindingRows,
    withholdingPrintFields,
  } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, select, values, zeroAmounts } = withholdingPrintFields("frm1600:");
  export const printBindings: readonly PrintBinding[] = [
    select("j_id201", "", labeledPrintMonths),
    ...blank("txtYear"),
    ...choices("j_id217", { "j_id217:_1": "Y", "j_id217:_2": "N" }, "j_id217:_2"),
    ...values("0", "txtSheets"),
    ...choices("j_id252", { "j_id252:_1": "Y", "j_id252:_2": "N" }),
    ...blank("txtTIN1", "txtTIN2", "txtTIN3", "txtBranchCode"),
    { id: "rdoSelect", key: "frm1600:txtRDOCode" },
    ...blank("txtLineBus", "txtPayerName", "txtTelNum", "txtAddress", "txtZipCode"),
    ...choices("j_id392", { "j_id392:_1": "P", "j_id392:_2": "G" }),
    ...choices("rdTreaty", { "rdTreaty:_1": "Y", "rdTreaty:_2": "N" }, "rdTreaty:_2"),
    select("selTreaty", "", { "0": "-", "1": "Special Law" }),
    ...zeroAmounts(
      "txtTax14", "txtTax15", "txtTax16", "txtTax17A", "txtTax17B", "txtTax17C", "txtTax17D",
      "txtTax18",
    ),
    ...printBindingRows(1, 10, row => [
      ...blank(
        `dtSched:txtTin${row}`, `dtSched:txtFullname${row}`, `dtSched:drpAtcCode:${row}`,
        `dtSched:naturePayment${row}`, `dtSched:amount${row}`, `dtSched:txtRatePercent${row}`,
      ),
      ...zeroAmounts(`dtSched:taxWithheld${row}`),
    ]),
    ...zeroAmounts("dtSched:TotaltaxWithheld"),
  ];
</script>

<script lang="ts">
  import PrintCheck from "./print-check.svelte";
  import ContinuationPages from "./continuation-pages.svelte";
  import PrintText from "./print-text.svelte";
  import { createWithholdingPrintModel } from "#lib/printing/withholding-print-model.ts";
  let { values }: { values: Record<string, string> } = $props();
  const model = $derived(
    createWithholdingPrintModel("1600", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1600" aria-label="BIR Form 1600 print preview">
  <div class="withholding-print-page-content wh-page-1600-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-83df383ff3c7" id="wrapper">
      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-03cbb4deea31">
        <tbody><tr><td>
              <div id="formPaper">
                <div id="mainContent">
                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1f4b83a347a2">
                    <tbody><tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-4d8730e8a1e5">
                            <tbody><tr>
                                <td class="wh-inline-c94d939e61dc">
                                  <p>
                                    <img alt="birlogo" class="wh-inline-0c0d8c42d652" height="49" src="/forms/withholding/shared/birflog.gif" width="51"/>
                                  </p>
                                  <p></p>
                                  <p></p></td>
                                <td class="wh-inline-0ce8da9bfb65">
                                  <span class="wh-inline-429482632af7">Republika ng Pilipinas
                                    <br />Kagawaran ng Pananalapi
                                    <br />Kawanihan ng Rentas Internas</span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-aec978eca301">Monthly Remittance Return of<br/>Value-Added Tax and Other<br />Percentage
                                    Taxes Withheld</span>
                                </td>
                                <td class="wh-inline-17b28d4523d2">
                                  <span class="wh-inline-429482632af7">BIR Form No.<br /></span>
                                  <span class="wh-inline-c1d61ad77e0f">1600<br /></span>
                                  <span class="wh-inline-429482632af7">September 2005 (ENCS)</span>
                                </td></tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="wh-inline-93e1d868f34b" colspan="4"><div class="wh-inline-9cb088a595d0">
                                    <span class="wh-inline-232ced7b40ab">Under RAs 1051, 7649, 8241, 8424 and 9337</span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td class="tblFormTd wh-inline-b83cf8b4d281">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-81ce0868c031">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">1</span></td>
                                        <td colspan="2"><span class="wh-inline-cb3a2164388b">For the Month (MM/YYYY)</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <span aria-label="j_id201" class="iceSelOneMnu fieldSelect1 labels wh-print-select" data-field-id="frm1600:j_id201" data-print-control="select" id="frm1600:j_id201">{model.text["frm1600:j_id201"] ?? ""}</span>
                                          <PrintText {model} id="frm1600:txtYear" class="wh-source-size-4" maxlength={4} size={4} />
                                        </td>
                                        <td> </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-2df4abdee0e4">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-ccf48194ef5e">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">2</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Amended Return?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669" id="frm1600:j_id217">
                                            <div class="wh-inline-9284f1c636b2">
                                              <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-ff315a0771e7">
                                                <tbody>
                                                  <tr>
                                                    <td><PrintCheck {model} type="radio" id="frm1600:j_id217:_1" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-766562615de5">Yes</span>
                                                    </td>
                                                    <td><PrintCheck {model} type="radio" id="frm1600:j_id217:_2" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-766562615de5">No</span></td>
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
                                <td class="tblFormTd wh-inline-8ee7c2ceb529">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-efff380e4e28">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">3</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td><PrintText {model} id="frm1600:txtSheets" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-ed0d81a9c3ab">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b5f491b24973">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">4</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Any Taxes Withheld?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <fieldset class="iceSelOneRb fieldText1 wh-inline-3276beb56669" id="frm1600:j_id252">
                                            <div class="wh-inline-9284f1c636b2">
                                              <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-c9eced488256">
                                                <tbody>
                                                  <tr>
                                                    <td><PrintCheck {model} type="radio" id="frm1600:j_id252:_1" /><span class="wh-inline-766562615de5">Yes</span>
                                                    </td>
                                                    <td><PrintCheck {model} type="radio" id="frm1600:j_id252:_2" /><span class="wh-inline-766562615de5">No</span></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="tblFormTdPart">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-03cbf689415f">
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-58b9a1c49c91">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-4b99755e832c">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">5</span></td>
                                        <td>
                                          <span class="wh-inline-cb3a2164388b">TIN
                                          </span>
                                          <span class="wh-inline-649b1ec8a1ed">
                                            <PrintText {model} id="frm1600:txtTIN1" class="wh-source-size-2" maxlength={3} size={2} />
                                            <PrintText {model} id="frm1600:txtTIN2" class="wh-source-size-2" maxlength={3} size={2} />
                                            <PrintText {model} id="frm1600:txtTIN3" class="wh-source-size-2" maxlength={3} size={2} />
                                            <PrintText {model} id="frm1600:txtBranchCode" class="wh-source-size-2" maxlength={5} size={2} />
                                          </span>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-b210dc6fd110">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b852b61a4ac3">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">6</span><span class="wh-inline-cb3a2164388b">RDO Code
                                          </span></td>
                                        <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-d13a02fbb17a">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6afbbe8d27c3">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">7</span></td>
                                        <td>
                                          <span class="wh-inline-cb3a2164388b">Line of Business/Occupation
                                          </span>
                                          <span class="wh-inline-649b1ec8a1ed">
                                            <PrintText {model} id="frm1600:txtLineBus" class="wh-source-size-20" maxlength={60} size={20} />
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-b5bfcb1cc47d">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b7208bb06ad3">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b7208bb06ad3">
                                            <tbody><tr>
                                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">8</span></td>
                                                <td><span class="wh-inline-cb3a2164388b">Withholding Agent's Name
                                                    (Last Name, First Name,
                                                    Middle Name for Individuals)
                                                    /(Registered Name for
                                                    Non-Individuals)</span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b7208bb06ad3">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1600:txtPayerName" class="wh-source-size-70" maxlength={50} size={70} /></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-b41f9158b2dd">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-c9c460faffc3">
                                    <tbody><tr>
                                        <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">9</span><span class="wh-inline-cb3a2164388b">Telephone Number</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1600:txtTelNum" class="wh-source-size-15" maxlength={20} size={15} />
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-b5bfcb1cc47d">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b7208bb06ad3">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b7208bb06ad3">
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
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b7208bb06ad3">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1600:txtAddress" class="wh-source-size-70" maxlength={150} size={70} /></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-5b89105c6540">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-c9c460faffc3">
                                    <tbody><tr>
                                        <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">11</span><span class="wh-inline-cb3a2164388b">Zip Code</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1600:txtZipCode" class="wh-source-size-12" maxlength={12} size={12} />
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-27daa57e7ac5">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-bf74ab1c33c3">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-97ed72a3d145">
                                    <tbody><tr>
                                        <td class="wh-inline-457aefb99927"><span class="wh-inline-4cf6c17959a7">12</span><span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <fieldset class="iceSelOneRb fieldText1 wh-inline-4dffa5c2f8e5" id="frm1600:j_id392">
                                              <div class="wh-inline-9284f1c636b2">
                                                <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-b63aacdca7b1">
                                                  <tbody>
                                                    <tr>
                                                      <td><PrintCheck {model} type="radio" id="frm1600:j_id392:_1" /><span class="iceSelOneRb fieldText1 wh-inline-df8bcce4c703">Private</span>
                                                      </td>
                                                      <td><PrintCheck {model} type="radio" id="frm1600:j_id392:_2" /><span class="iceSelOneRb fieldText1 wh-inline-df8bcce4c703">Government</span></td>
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
                                <td class="tblFormTd wh-inline-d206ab5dfe1d">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f2eb31bbad03">
                                    <tbody><tr>
                                        <td class="wh-inline-6ebe5801530e"><span class="wh-inline-4cf6c17959a7">13</span><span class="wh-inline-cb3a2164388b">Are there payees availing of tax
                                            relief under Special Law or
                                            International Tax Treaty?</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-3abed13f42d0">
                                            <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-46d4f2462766">
                                              <tbody>
                                                <tr>
                                                  <td><PrintCheck {model} type="radio" id="frm1600:rdTreaty:_1" /><span class="wh-inline-766562615de5">Yes</span>
                                                  </td>
                                                  <td><PrintCheck {model} type="radio" id="frm1600:rdTreaty:_2" /><span class="wh-inline-766562615de5">No</span></td>
                                                </tr>
                                              </tbody>
                                            </table>
                                          </div>
                                          <div class="wh-inline-9126384fe65b">
                                            If yes, specify
                                            <span aria-label="selTreaty" class="labels wh-print-select wh-inline-3276beb56669" data-field-id="frm1600:selTreaty" data-print-control="select" id="frm1600:selTreaty">{model.text["frm1600:selTreaty"] ?? ""}</span>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-3709648fafb2">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-3af4e1f85162">
                                    <tbody><tr>
                                        <td class="wh-inline-605548cec216">
                                          <span class="wh-inline-4cf6c17959a7">Part II</span></td>
                                        <td class="wh-inline-605548cec216">
                                          <span class="wh-inline-03a84e47fc53">Computation of Tax</span></td>
                                        <td>
                                          <a id="btnAddATCPartII">ATC</a>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-3709648fafb2">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a5c437edf74d" id="tblPartIIComputeTax">
                                    <thead>
                                      <tr>
                                        <td class="padder1Em wh-inline-69652284d042"><span class="wh-inline-dd2eceacf41a">NATURE OF INCOME PAYMENT
                                          </span></td>
                                        <td class="wh-inline-be93aa044c2c"><span class="wh-inline-dd2eceacf41a">ATC</span></td>
                                        <td class="wh-inline-b551f937d48b"><span class="wh-inline-dd2eceacf41a">TAX BASE</span></td>
                                        <td class="wh-inline-8f448794e90d"><span class="wh-inline-dd2eceacf41a">TAX RATE</span></td>
                                        <td class="wh-inline-f99c236f78b6"><span class="wh-inline-dd2eceacf41a">TAX REQUIRED TO <br /> BE WITHHELD</span></td>
                                      </tr>
                                    </thead>
                                    <tbody class="modalContent" id="tbodyComputeTax">{#each model.atcRows as row, index (row.id)}<tr><td class="wh-atc-description">{row.description}</td>{#each row.cells as cell, cellIndex (cell.id)}<td><input type="text" readonly aria-label={cell.id} class={["wh-inline-4be03d4e8cf1", "wh-inline-5f326564a568 wh-source-size-20", "wh-inline-437d83d00442", "wh-inline-5f326564a568 wh-source-size-20"][cellIndex]} size={[20, 20, 20, 20][cellIndex]} data-print-control="text" data-print-value data-field-id={cell.id} id={cell.id} value={cell.value} />{#if cellIndex === 2}%{/if}</td>{/each}</tr>{/each}</tbody>
                                  </table>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-1f4b83a347a2">
                            <tbody><tr>
                                <td class="tblFormTd">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9b05923994ab">
                                    <tbody><tr>
                                        <td class="wh-inline-ddeef09a9a23"><span class="wh-inline-4cf6c17959a7">14</span></td>
                                        <td class="wh-inline-8217b972bd3b"><span class="wh-inline-cb3a2164388b">
                                          </span><span class="wh-inline-97f71f169000">Total Tax Required to be Withheld
                                            and Remitted</span></td>
                                        <td class="wh-inline-f7c49be501ad">
                                          <div class="spacePadder"></div>
                                        </td>
                                        <td class="wh-inline-c8494597e7b2"><span class="spacePadder"><span class="wh-inline-4cf6c17959a7">14</span>
                                            <PrintText {model} id="frm1600:txtTax14" class="wh-inline-339ab0a6f191 wh-source-size-20" maxlength={25} size={20} />
                                          </span></td>
                                      </tr>
                                      <tr>
                                        <td><span class="wh-inline-4cf6c17959a7">15</span></td>
                                        <td><span class="wh-inline-97f71f169000">
                                            Less: Tax Remitted in Return
                                            Previously Filed, if this is an
                                            amended return</span></td>
                                        <td>
                                          <div class="spacePadder"></div>
                                        </td>
                                        <td><span class="spacePadder"><span class="wh-inline-4cf6c17959a7">15</span>
                                            <PrintText {model} id="frm1600:txtTax15" class="wh-inline-8cc7a2448d17 wh-source-size-20" maxlength={25} size={20} />
                                          </span></td>
                                      </tr>
                                      <tr>
                                        <td><span class="wh-inline-4cf6c17959a7">16</span></td>
                                        <td><span class="wh-inline-97f71f169000">Tax Still Due / (Overremittance)</span></td>
                                        <td>
                                          <div class="spacePadder"></div>
                                        </td>
                                        <td><span class="spacePadder"><span class="wh-inline-4cf6c17959a7">16</span>
                                            <PrintText {model} id="frm1600:txtTax16" class="wh-inline-451791d184f7 wh-source-size-20" maxlength={25} size={20} />
                                          </span></td>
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
                                          <table class="wh-inline-759632d9d0a4">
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
                                          <table class="wh-inline-114e37a08397">
                                            <tbody>
                                              <tr>
                                                <td class="wh-inline-e8d6739fc4b5">
                                                  <span class="wh-inline-649b1ec8a1ed"><b>17A</b>
                                                    <PrintText {model} id="frm1600:txtTax17A" class="wh-inline-80ec55322565 wh-source-size-15" maxlength={25} size={15} />
                                                  </span>
                                                </td>
                                                <td class="wh-inline-e8d6739fc4b5">
                                                  <span class="wh-inline-649b1ec8a1ed"><b>17B</b>
                                                    <PrintText {model} id="frm1600:txtTax17B" class="wh-inline-386bb5d6139a wh-source-size-15" maxlength={25} size={15} />
                                                  </span>
                                                </td>
                                                <td class="wh-inline-84a3bc4a33d3">
                                                  <span class="wh-inline-649b1ec8a1ed"><b>17C</b>
                                                    <PrintText {model} id="frm1600:txtTax17C" class="wh-inline-386bb5d6139a wh-source-size-15" maxlength={25} size={15} />
                                                  </span>
                                                </td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                        <td>
                                          <div class="spacePadder">
                                            <span class="wh-inline-4cf6c17959a7">17D</span>
                                            <PrintText {model} id="frm1600:txtTax17D" class="wh-inline-451791d184f7 wh-source-size-20" maxlength={15} size={20} />
                                          </div>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td><span class="wh-inline-4cf6c17959a7">18</span></td>
                                        <td colspan="2"><span class="wh-inline-cb3a2164388b">
                                          </span><span class="wh-inline-97f71f169000">Total Amount Still
                                            Due/(Overremittance) (Sum of items
                                            16 &amp; 17D)</span></td>
                                        <td>
                                          <div class="spacePadder">
                                            <span class="wh-inline-4cf6c17959a7">18</span>
                                            <PrintText {model} id="frm1600:txtTax18" class="iceInpTxt-dis wh-inline-451791d184f7 wh-source-size-20" maxlength={15} size={20} />
                                          </div>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td colspan="2"><span class="wh-inline-97f71f169000">For late filers with
                                            overremittance, extend amount of
                                            Penalties (Item 17D to 18)</span></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-fc8bcc9b917b">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-3709648fafb2">
                                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-a5c437edf74d" id="tblScheduleII">
                                    <tbody><tr>
                                        <td colspan="2"> Schedule II </td>
                                        <td class="wh-inline-a30033456d9a" colspan="6">
                                          ALPHABETICAL LIST OF PAYEES FROM WHOM
                                          TAXES WERE WITHHELD <br />(Attach
                                          additional sheet/s if necessary)</td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td class="wh-inline-69491e56fcbe" colspan="2"><span class="wh-inline-97f71f169000">PAYEE DETAILS</span></td>
                                        <td class="wh-inline-a30033456d9a">
                                        </td>
                                        <td class="wh-inline-69491e56fcbe" colspan="4"><span class="wh-inline-97f71f169000">INCOME PAYMENT/TAX WITHHELD DETAILS</span></td>
                                      </tr>
                                      <tr><td class="wh-inline-60ff86cf3b60"><span class="wh-inline-97f71f169000">(1) <br /> SEQ <br />NO.
                                          </span>
                                        </td>
                                        <td class="wh-inline-60ff86cf3b60"><span class="wh-inline-97f71f169000">(2) TIN</span></td>
                                        <td class="wh-inline-3709648fafb2">
                                          <span class="wh-inline-97f71f169000">
                                            (3) INDIVIDUAL/ CORPORATION (LAST
                                            NAME, FIRST NAME, MIDDLE NAME FOR
                                            INDIVIDUALS OR REGISTERED NAME FOR
                                            NON-INDIVIDUALS)
                                          </span>
                                        </td>
                                        <td> </td>
                                        <td class="wh-inline-60ff86cf3b60"><span class="wh-inline-97f71f169000">(4) ATC</span></td>
                                        <td class="wh-inline-60ff86cf3b60"><span class="wh-inline-97f71f169000">(5) NATURE OF PAYMENT</span></td>
                                        <td class="wh-inline-60ff86cf3b60"><span class="wh-inline-97f71f169000">(6) AMOUNT</span>
                                        </td>
                                        <td class="wh-inline-60ff86cf3b60"><span class="wh-inline-97f71f169000">(7) TAX RATE(%)
                                          </span></td>
                                        <td class="wh-inline-60ff86cf3b60">
                                          <span class="wh-inline-97f71f169000">(8) TAX REQUIRED TO BE WITHHELD
                                          </span>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td class="wh-inline-df13d838da54">1</td>
                                        <td class="wh-inline-245aee045aae"><PrintText {model} id="frm1600:dtSched:txtTin1" class="wh-inline-81ef67fbe949" maxlength={14} /></td>
                                        <td class="wh-inline-4db315f9cbed"><PrintText {model} id="frm1600:dtSched:txtFullname1" class="wh-inline-81ef67fbe949" maxlength={50} /></td>
                                        <td class="wh-inline-8f788499dc44"><a id="frm1600:dtSched:btnATCcode1">ATC</a></td>
                                        <td class="wh-inline-8f448794e90d"><PrintText {model} id="frm1600:dtSched:drpAtcCode:1" class="wh-inline-810a2209b92c" /></td>
                                        <td class="wh-inline-111db8d93b5f"><PrintText {model} id="frm1600:dtSched:naturePayment1" /></td>
                                        <td class="wh-inline-14ba891a513d"><PrintText {model} id="frm1600:dtSched:amount1" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={25} size={20} /></td>
                                        <td class="wh-inline-8f788499dc44"><PrintText {model} id="frm1600:dtSched:txtRatePercent1" class="wh-inline-9a14657ecd80" /></td>
                                        <td class="wh-inline-111db8d93b5f">
                                          <PrintText {model} id="frm1600:dtSched:taxWithheld1" class="wh-inline-01618ce8c78b wh-source-size-20" maxlength={25} size={20} /></td>
                                      </tr>
                                      {#each [2, 3, 4, 5, 6, 7, 8, 9, 10] as row (row)}
                                        <tr>
                                          <td>{row}</td>
                                          <td><PrintText {model} id="frm1600:dtSched:txtTin{row}" class="wh-inline-81ef67fbe949" maxlength={14} /></td>
                                          <td><PrintText {model} id="frm1600:dtSched:txtFullname{row}" class="wh-inline-81ef67fbe949" maxlength={50} /></td>
                                          <td><!-- svelte-ignore a11y_missing_attribute (inert print anchor for the ATC label) --><a id="frm1600:dtSched:btnATCcode{row}">ATC</a></td>
                                          <td><PrintText {model} id="frm1600:dtSched:drpAtcCode:{row}" class="wh-inline-810a2209b92c" /></td>
                                          <td><PrintText {model} id="frm1600:dtSched:naturePayment{row}" /></td>
                                          <td><PrintText {model} id="frm1600:dtSched:amount{row}" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={25} size={20} /></td>
                                          <td><PrintText {model} id="frm1600:dtSched:txtRatePercent{row}" class="wh-inline-75c4e5907460" /></td>
                                          <td>
                                            <PrintText {model} id="frm1600:dtSched:taxWithheld{row}" class="wh-inline-01618ce8c78b wh-source-size-20" maxlength={25} size={20} /></td>
                                        </tr>
                                      {/each}
                                      <tr>
                                        <td colspan="2">Total</td>
                                        <td colspan="6"></td>
                                        <td><PrintText {model} id="frm1600:dtSched:TotaltaxWithheld" class="wh-inline-01618ce8c78b wh-source-size-20" maxlength={25} size={20} />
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
                          <div class="imgClass wh-inline-27f58bf86d3b">
                            <table class="wh-inline-b5fa6c040199">
                              <colgroup><col class="wh-inline-73f83b4aa463" />
                                <col class="wh-inline-73f83b4aa463" />
                                <col class="wh-inline-73f83b4aa463" />
                                <col class="wh-inline-73f83b4aa463" />
                                <col class="wh-inline-1a5329f85423" />
                              </colgroup><tbody><tr>
                                  <td colspan="5">I declare, under the penalties of perjury,
                                    that this return has been made in good
                                    faith, verified by me, and to the best of my
                                    knowledge, and belief,
                                    <br />is true and correct, pursuant to the
                                    provisions of the National Internal Revenue
                                    Code, as amended, and the regulations issued
                                    under authority thereof.<br /></td>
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
                                  <td colspan="2">______________________________
                                    <br />Title/Position of Signatory</td>
                                  <td colspan="2">______________________________
                                    <br />TIN of Signatory</td>
                                  <td>______________________________
                                    <br />Title/Position of Signatory</td>
                                </tr>
                                <tr>
                                  <td colspan="2">______________________________________
                                    <br />Tax Agent Acc. No./ Atty's Roll No.
                                    (If Applicable)</td>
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
                          <div class="imgClass wh-inline-27f58bf86d3b">
                            <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" id="frm1600:jurat" src="/forms/withholding/1600/1600_new.jpg" width="983"/>
                          </div>
                          <div class="imgClass wh-inline-686f65fb70d5">
                            <table class="wh-inline-cbdf6b4521c4">
                              <tbody><tr>
                                  <td>Machine Validation/Revenue Official Receipt
                                    Details (If not filed with an Authorized
                                    Agent Bank)<br /><br /><br /><br /><br /><br/><br /><br /><br /></td>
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
            </td>
            <td class="wh-inline-3709648fafb2"><img alt="BIR form identifying mark" id="frm1600:bcsImg" src="/forms/withholding/shared/BCS.jpg"/></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <ContinuationPages code="1600" {model} />
</article>
