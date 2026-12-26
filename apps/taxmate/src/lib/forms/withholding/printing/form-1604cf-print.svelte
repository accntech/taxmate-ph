<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import {
    annualRemittanceScheduleBindings,
    numberedPrintMonths,
    withholdingPrintFields,
  } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, select, values } = withholdingPrintFields("frm1604cf:");
  export const printBindings: readonly PrintBinding[] = [
    ...blank("txtYear"),
    ...choices("amendedRtn", { "amendedRtn_1": "Y", "amendedRtn_2": "N" }, "amendedRtn_2"),
    ...values("0", "txtSheets"),
    ...blank("tinA", "tinB", "tinC", "branchCode"),
    { id: "rdoSelect", key: "frm1604cf:txtRDOCode" },
    ...blank(
      "description", "registeredName", "telephoneNumber", "registeredAddress", "zipCode",
    ),
    ...choices("releasedOfFunds", {
      "releasedOfFunds_1": "Y", "releasedOfFunds_2": "N",
    }, "releasedOfFunds_2"),
    select("txtRefMonth", "", { "00": "", ...numberedPrintMonths }),
    ...blank("txtRefDate", "txtRefYear", "txt12"),
    select("select13", "", { "00": "", ...numberedPrintMonths }),
    ...choices("categoryAgent", { "categoryAgent_1": "P", "categoryAgent_2": "G" }),
    ...annualRemittanceScheduleBindings("frm1604cf:", 1, 12, "BankVal", true),
    ...annualRemittanceScheduleBindings("frm1604cf:", 2, 12, "BankVal"),
    ...annualRemittanceScheduleBindings("frm1604cf:", 3, 12, "BankVal"),
    ...annualRemittanceScheduleBindings("frm1604cf:", 4, 4, "BankVal"),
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
    createWithholdingPrintModel("1604CF", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1604CF" aria-label="BIR Form 1604CF print preview">
  <div class="withholding-print-page-content wh-page-1604cf-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-1c3f32c4364c" id="wrapper">
      <div id="formPaper">
        <div id="mainContent">
          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-326fc4820d8f">
            <tbody><tr>
                <td>
                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-eaa388e3b68a">
                    <tbody><tr>
                        <td class="wh-inline-c94d939e61dc">
                          <p>
                            <img alt="birlogo" class="wh-inline-0c0d8c42d652" height="49" src="/forms/withholding/shared/birflog.gif" width="51"/>
                          </p>
                        </td>
                        <td class="wh-inline-2940ef0daad0">
                          <span class="wh-inline-429482632af7">Republika ng Pilipinas
                            <br />Kagawaran ng Pananalapi
                            <br />Kawanihan ng Rentas
                            <br />Internas</span>
                        </td>
                        <td class="wh-inline-a30033456d9a">
                          <span class="wh-inline-efa796cba67a">
                            Annual Information Return<br />
                            of Income Taxes Withheld on<br />
                            Compensation and Final Withholding Taxes
                          </span>
                        </td>
                        <td class="wh-inline-9b7f7f671c60">
                          <span class="wh-inline-429482632af7">BIR Form No.<br /></span>
                          <span class="wh-inline-5a0d0110f5a9">1604-CF<br /></span>
                          <span class="wh-inline-429482632af7">July 2008(ENCS)</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-007db826741b">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-183aa7df47ed">
                            <tbody><tr>
                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">1</span></td>
                                <td colspan="2"><span class="wh-inline-cb3a2164388b">For the Year (YYYY)
                                    <PrintText {model} id="frm1604cf:txtYear" class="wh-source-size-5" maxlength={4} size={5} />
                                  </span></td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-5890baff3197">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-0b1c5d170ebf">
                            <tbody><tr>
                                <td class="wh-inline-38eb7c1ab5d2"><span class="wh-inline-4cf6c17959a7">2</span></td>
                                <td class="wh-inline-1a5329f85423"><span class="wh-inline-cb3a2164388b">Amended Return?</span></td>
                                <td class="wh-inline-21f315789b7b">
                                  <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669" id="frm1604cf:j_id217">
                                    <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-cde08151d231">
                                      <tbody>
                                        <tr>
                                          <td><PrintCheck {model} type="radio" id="frm1604cf:amendedRtn_1" /><span class="wh-inline-cb3a2164388b">Yes</span>
                                          </td>
                                          <td><PrintCheck {model} type="radio" id="frm1604cf:amendedRtn_2" /><span class="wh-inline-cb3a2164388b">No</span></td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </fieldset>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-2ed31d8be076">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2aebbc259fe8">
                            <tbody><tr>
                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">3</span></td>
                                <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached?
                                    <PrintText {model} id="frm1604cf:txtSheets" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} />
                                  </span></td>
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
                  <table border="1" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTdPart">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-d2ab23440b9b">
                            <tbody><tr>
                                <td class="wh-inline-ae5bb6dc1201"><span class="wh-inline-dd2eceacf41a">Part I</span></td>
                                <td class="wh-inline-2ea09d9b12c3"><span class="wh-inline-7dbd70daabfc">Background Information</span></td>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-007db826741b">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a4c1124eac28">
                            <tbody><tr>
                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">4</span></td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">TIN
                                  </span>
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604cf:tinA" class="wh-source-size-2" maxlength={3} size={2} />
                                    <PrintText {model} id="frm1604cf:tinB" class="wh-source-size-2" maxlength={3} size={2} />
                                    <PrintText {model} id="frm1604cf:tinC" class="wh-source-size-2" maxlength={3} size={2} />
                                    <PrintText {model} id="frm1604cf:branchCode" class="wh-source-size-2" maxlength={5} size={2} />
                                  </span>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-b41f9158b2dd">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f51a34e6a157">
                            <tbody><tr>
                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">5</span><span class="wh-inline-cb3a2164388b">RDO Code
                                  </span></td>
                                <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-ee18e890dfc1">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2895bf9fc44c">
                            <tbody><tr>
                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">6</span></td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">Line of Business/Occupation
                                  </span>
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604cf:description" class="wh-source-size-20" maxlength={30} size={20} />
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-e4184a0e1cb3">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-158afaf3d404">
                            <tbody><tr>
                                <td class="wh-inline-8ee9b0356bbd">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-322725339a93">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">7</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Taxpayer's Name (Last Name, First
                                            Name, Middle Name for
                                            Individuals)/(Registered Name for
                                            Non-Individuals)</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-322725339a93">
                                    <tbody><tr>
                                        <td class="wh-inline-6b6ee2d44756">
                                        </td>
                                        <td><PrintText {model} id="frm1604cf:registeredName" class="wh-source-size-70" maxlength={70} size={70} /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-f2d58f96db5c">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-48f3cfcfcc42">
                            <tbody><tr>
                                <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">8</span><span class="wh-inline-cb3a2164388b">Telephone Number</span></td>
                              </tr>
                              <tr>
                                <td>
                                  <div class="wh-inline-a30033456d9a">
                                    <PrintText {model} id="frm1604cf:telephoneNumber" class="wh-source-size-15" maxlength={20} size={15} />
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-dd1e19e75217">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-15fcf86bdc29">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-15fcf86bdc29">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">9</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Registered Address</span></td>
                                        <td><PrintText {model} id="frm1604cf:registeredAddress" class="wh-source-size-70" maxlength={70} size={70} /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-e27cc78d192a">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-d74bda6ec0e4">
                            <tbody><tr>
                                <td class="wh-inline-04d4f857303d"><span class="wh-inline-4cf6c17959a7">10</span><span class="wh-inline-cb3a2164388b">Zip Code</span></td>
                                <td>
                                  <div class="wh-inline-9cb088a595d0">
                                    <PrintText {model} id="frm1604cf:zipCode" class="wh-source-size-12" maxlength={12} size={12} />
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td class="tblFormTd wh-inline-3709648fafb2" colspan="2">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-e0cb9eb047fd">
                            <tbody><tr>
                                <td class="wh-inline-dd8759b400e4">
                                  <span class="wh-inline-4cf6c17959a7">11</span>
                                  <span class="wh-inline-cb3a2164388b">In case of overwithholding/overremittance
                                    after the year-end adjustment on
                                    compensation,<br />
                                           have you released the refunds to your employees?</span>
                                </td>
                                <td class="wh-inline-6e88730cdd56">
                                  <span class="wh-inline-429482632af7">If yes, specify the date of refund
                                    (mm/dd/yyyy)</span>
                                </td>
                              </tr>
                              <tr>
                                <td class="wh-inline-a30033456d9a">
                                  <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-ce3c0fe903e0" id="frm1604cf:j_id398">
                                    <div class="wh-inline-5c8a2699196f">
                                      <div class="wh-inline-9cb088a595d0"></div>
                                      <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-c064c0c9f0c6">
                                        <tbody>
                                          <tr>
                                            <td><span class="wh-inline-429482632af7">
                                                <PrintCheck {model} type="radio" id="frm1604cf:releasedOfFunds_1" />
                                                <span class="wh-inline-cb3a2164388b">Yes</span>
                                              </span></td>
                                            <td><span class="wh-inline-429482632af7">
                                                <PrintCheck {model} type="radio" id="frm1604cf:releasedOfFunds_2" />
                                                <span class="wh-inline-cb3a2164388b">No</span>
                                              </span></td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </div>
                                  </fieldset>
                                </td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">
                                    <span aria-label="txtRefMonth" class="iceSelOneMnu-dis labels wh-print-select" data-field-id="frm1604cf:txtRefMonth" data-print-control="select" id="frm1604cf:txtRefMonth">{model.text["frm1604cf:txtRefMonth"] ?? ""}</span>
                                    <PrintText {model} id="frm1604cf:txtRefDate" class="iceInpTxt-dis wh-source-size-2" maxlength={2} size={2} />
                                    <PrintText {model} id="frm1604cf:txtRefYear" class="iceInpTxt-dis wh-source-size-4" maxlength={4} size={4} />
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-a79ec93d35c6">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-8a372e493435">
                            <tbody><tr>
                                <td class="wh-inline-ca629fed53a8"><span class="wh-inline-4cf6c17959a7">12</span><span class="wh-inline-cb3a2164388b">Total Amount of Overremittance on Tax
                                    Withheld under Compensation
                                  </span></td>
                                <td class="wh-inline-36fe9f8cef2e">
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604cf:txt12" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-17" maxlength={17} size={17} />
                                  </span>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-27f64aadb38f"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6a9a28c8e0c7">
                            <tbody><tr>
                                <td class="wh-inline-e48c3e299fc0"><span class="wh-inline-4cf6c17959a7">13</span><span class="wh-inline-cb3a2164388b">Month of First Crediting of Overremittance</span></td>
                                <td class="wh-inline-69652284d042"><span class="wh-inline-649b1ec8a1ed">
                                    <span aria-label="select13" class="iceSelOneMnu-dis labels wh-print-select" data-field-id="frm1604cf:select13" data-print-control="select" id="frm1604cf:select13">{model.text["frm1604cf:select13"] ?? ""}</span>
                                  </span></td>
                              </tr>
                            </tbody>
                          </table></td>
                        <td class="tblFormTd wh-inline-5890baff3197">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-87f81dfb2995">
                            <tbody><tr>
                                <td class="wh-inline-04d4f857303d"><span class="wh-inline-4cf6c17959a7">14</span><span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span></td>
                                <td class="wh-inline-04d4f857303d">
                                  <div class="wh-inline-a30033456d9a">
                                    <fieldset class="wh-inline-0e0ac6cf250a" id="frm1604cf:j_id392">
                                      <div class="wh-inline-69074f3d5ca3">
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-ae32e3de46e4">
                                          <tbody>
                                            <tr>
                                              <td><PrintCheck {model} type="radio" id="frm1604cf:categoryAgent_1" />
                                                <span class="wh-inline-cb3a2164388b">Private</span>
                                              </td>
                                              <td><PrintCheck {model} type="radio" id="frm1604cf:categoryAgent_2" />
                                                <span class="wh-inline-cb3a2164388b">Government</span></td>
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
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTdPart">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-81ec95f53f2d">
                            <tbody><tr>
                                <td class="wh-inline-36fe9f8cef2e">
                                  <span class="wh-inline-dd2eceacf41a">Part II</span></td>
                                <td class="wh-inline-574b29391e25">
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-7dbd70daabfc">S u m m a r y   o f   R e m i t t a n c e
                                      s</span>
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td class="tblFormTdPart"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-81ec95f53f2d">
                            <tbody><tr>
                                <td class="wh-inline-36fe9f8cef2e">
                                  <span class="wh-inline-dd2eceacf41a">Schedule 1</span></td>
                                <td class="wh-inline-574b29391e25"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000"><span class="wh-inline-cb3a2164388b"><b>R e m i t t a n c e   p e r   B I R  
                                          F o r m   N o.   1 6 0 1 - C</b></span></span>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd"><table border="1" cellpadding="0" cellspacing="0" class="wh-inline-605e5fd35839">
                            <tbody><tr>
                                <td class="wh-inline-be93aa044c2c"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">MONTH</span>
                                  </div></td>
                                <td class="wh-inline-be7269108542"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">DATE OF REMITTANCE</span>
                                  </div></td>
                                <td class="wh-inline-be7269108542"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">NAME OF BANK/BANK CODE/ROR NO., IF ANY</span>
                                  </div></td>
                                <td class="wh-inline-be7269108542"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TAXES WITHHELD</span>
                                  </div></td>
                                <td class="wh-inline-be7269108542"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">ADJUSTMENT</span>
                                  </div></td>
                                <td class="wh-inline-be7269108542"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">PENALTIES</span>
                                  </div></td>
                                <td class="wh-inline-be7269108542"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TOTAL AMOUNT REMITTED</span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">JAN</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604cf:txtSched1Date1" class="iceInpTxt wh-inline-5e9ac384546b wh-source-size-12" maxlength={10} size={12} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604cf:txtSched1BankVal1" class="iceInpTxt wh-source-size-12" maxlength={50} size={12} />
                                  </span>
                                </td>
                                <td>
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TaxWheld1" class="iceInpTxt wh-inline-bbdc0f6b7eb9 wh-source-size-20" maxlength={25} size={20} />
                                  </span>
                                </td>
                                <td>
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Adj1" class="iceInpTxt wh-inline-bbdc0f6b7eb9 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td>
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Pen1" class="iceInpTxt wh-inline-bbdc0f6b7eb9 wh-source-size-20" maxlength={25} size={20} />
                                  </span>
                                </td>
                                <td>
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TotalAmt1" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                  </span>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">FEB</span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604cf:txtSched1Date2" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-12" maxlength={10} size={12} />
                                  </span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604cf:txtSched1BankVal2" class="iceInpTxt wh-source-size-12" maxlength={50} size={12} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TaxWheld2" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Adj2" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Pen2" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TotalAmt2" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">MAR</span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604cf:txtSched1Date3" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-12" maxlength={10} size={12} />
                                  </span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604cf:txtSched1BankVal3" class="iceInpTxt wh-source-size-12" maxlength={50} size={12} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TaxWheld3" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Adj3" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Pen3" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TotalAmt3" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">APR</span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604cf:txtSched1Date4" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-12" maxlength={10} size={12} />
                                  </span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604cf:txtSched1BankVal4" class="iceInpTxt wh-source-size-12" maxlength={50} size={12} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TaxWheld4" class="iceInpTxt wh-inline-d039ea43e5f3 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Adj4" class="iceInpTxt wh-inline-d039ea43e5f3 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Pen4" class="iceInpTxt wh-inline-d039ea43e5f3 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1TotalAmt4" class="iceInpTxt-dis wh-inline-3a5c0b4b50e9 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                              </tr>
                              {#each [5, 6, 7, 8, 9, 10, 11, 12] as row (row)}
                                <tr>
                                  <td><span class="wh-inline-429482632af7">{printMonths[row - 1]}</span></td>
                                  <td class="wh-inline-a30033456d9a"><span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604cf:txtSched1Date{row}" class="iceInpTxt wh-inline-314f6f644eaa wh-source-size-12" maxlength={10} size={12} />
                                    </span></td>
                                  <td class="wh-inline-a30033456d9a"><span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604cf:txtSched1BankVal{row}" class="iceInpTxt wh-source-size-12" maxlength={50} size={12} />
                                    </span></td>
                                  <td><span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched1TaxWheld{row}" class="iceInpTxt wh-inline-d039ea43e5f3 wh-source-size-20" maxlength={25} size={20} />
                                    </span></td>
                                  <td><span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched1Adj{row}" class="iceInpTxt wh-inline-d039ea43e5f3 wh-source-size-20" maxlength={25} size={20} />
                                    </span></td>
                                  <td><span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched1Pen{row}" class="iceInpTxt wh-inline-d039ea43e5f3 wh-source-size-20" maxlength={25} size={20} />
                                    </span></td>
                                  <td><span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched1TotalAmt{row}" class="iceInpTxt-dis wh-inline-3a5c0b4b50e9 wh-source-size-20" maxlength={25} size={20} />
                                    </span></td>
                                </tr>
                              {/each}
                              <tr>
                                <td><span class="wh-inline-429482632af7">TOTAL</span></td>
                                <td> </td>
                                <td> </td>
                                <td><span class="wh-inline-3f9f0065d1a9">
                                    <PrintText {model} id="frm1604cf:txtSched1TaxWheldTotal" class="iceInpTxt-dis wh-inline-3a5c0b4b50e9 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1AdjTotal" class="iceInpTxt-dis wh-inline-f74eb3a71b30 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1PenTotal" class="iceInpTxt-dis wh-inline-f74eb3a71b30 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                                <td><span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604cf:txtSched1Total" class="iceInpTxt-dis wh-inline-3a5c0b4b50e9 wh-source-size-20" maxlength={25} size={20} />
                                  </span></td>
                              </tr>
                            </tbody>
                          </table></td>
                      </tr>
                      <tr>
                        <td class="tblFormTd"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-cf754d2a0594">
                            <tbody><tr>
                                <td class="wh-inline-36fe9f8cef2e">
                                  <span class="wh-inline-dd2eceacf41a">Schedule 2</span></td>
                                <td class="wh-inline-574b29391e25"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000"><span class="wh-inline-97f71f169000"><span class="wh-inline-cb3a2164388b"><b>R e m i t t a n c e   p e r   B I
                                            R   F o r m   N o.   1 6 0 1 - F</b></span></span><span class="wh-inline-6d319e71fe1f"></span></span>
                                  </div></td>
                              </tr>
                            </tbody>
                          </table></td>
                      </tr>
                      <tr>
                        <td class="tblFormTd"><table border="1" cellpadding="0" cellspacing="0" class="wh-inline-605e5fd35839">
                            <tbody><tr>
                                <td class="wh-inline-be93aa044c2c"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">MONTH</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">DATE OF REMITTANCE</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">NAME OF BANK/BANK CODE/ROR NO., IF ANY</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TAXES WITHHELD</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">PENALTIES</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TOTAL AMOUNT REMITTED</span>
                                  </div></td>
                              </tr>
                              {#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as row (row)}
                                <tr>
                                  <td><span class="wh-inline-429482632af7">{printMonths[row - 1]}</span></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-97f71f169000">
                                        <PrintText {model} id="frm1604cf:txtSched2Date{row}" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-14" maxlength={10} size={14} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-649b1ec8a1ed">
                                        <PrintText {model} id="frm1604cf:txtSched2BankVal{row}" class="iceInpTxt wh-source-size-20" maxlength={50} size={20} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-232ced7b40ab">
                                        <PrintText {model} id="frm1604cf:txtSched2TaxWheld{row}" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-232ced7b40ab">
                                        <PrintText {model} id="frm1604cf:txtSched2Pen{row}" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-232ced7b40ab">
                                        <PrintText {model} id="frm1604cf:txtSched2TotalAmt{row}" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                      </span>
                                    </div></td>
                                </tr>
                              {/each}
                              <tr>
                                <td><span class="wh-inline-429482632af7">TOTAL</span></td>
                                <td><div class="wh-inline-a30033456d9a"></div></td>
                                <td><div class="wh-inline-a30033456d9a"></div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-b06b2843c8f8">
                                      <PrintText {model} id="frm1604cf:txtSched2TaxWheldTotal" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched2PenTotal" class="iceInpTxt-dis wh-inline-814fd7bc6f1a wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched2Total" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                              </tr>
                            </tbody>
                          </table></td>
                      </tr>
                      <tr>
                        <td class="tblFormTd"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-81ec95f53f2d">
                            <tbody><tr>
                                <td class="wh-inline-36fe9f8cef2e">
                                  <span class="wh-inline-dd2eceacf41a">Schedule 3</span></td>
                                <td class="wh-inline-52ca25a48a95"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000"><span class="wh-inline-97f71f169000"><span class="wh-inline-97f71f169000"><span class="wh-inline-cb3a2164388b"><b>R e m i t t a n c e   p e r   B I
                                              R   F o r m   N o.   1 6 0 2</b></span></span><span class="wh-inline-6d319e71fe1f"></span></span><span class="wh-inline-6d319e71fe1f"></span></span>
                                  </div></td>
                              </tr>
                            </tbody>
                          </table></td>
                      </tr>
                      <tr>
                        <td class="tblFormTd"><table border="1" cellpadding="0" cellspacing="0" class="wh-inline-605e5fd35839">
                            <tbody><tr>
                                <td class="wh-inline-be93aa044c2c"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">MONTH</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">DATE OF REMITTANCE</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">NAME OF BANK/BANK CODE/ROR NO., IF ANY</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TAXES WITHHELD</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">PENALTIES</span>
                                  </div></td>
                                <td class="wh-inline-4db315f9cbed"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TOTAL AMOUNT REMITTED</span>
                                  </div></td>
                              </tr>
                              {#each [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as row (row)}
                                <tr>
                                  <td><span class="wh-inline-429482632af7">{printMonths[row - 1]}</span></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-97f71f169000">
                                        <PrintText {model} id="frm1604cf:txtSched3Date{row}" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-13" maxlength={10} size={13} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-649b1ec8a1ed">
                                        <PrintText {model} id="frm1604cf:txtSched3BankVal{row}" class="iceInpTxt wh-source-size-20" maxlength={50} size={20} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-232ced7b40ab">
                                        <PrintText {model} id="frm1604cf:txtSched3TaxWheld{row}" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-232ced7b40ab">
                                        <PrintText {model} id="frm1604cf:txtSched3Pen{row}" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                      </span>
                                    </div></td>
                                  <td><div class="wh-inline-a30033456d9a">
                                      <span class="wh-inline-232ced7b40ab">
                                        <PrintText {model} id="frm1604cf:txtSched3TotalAmt{row}" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                      </span>
                                    </div></td>
                                </tr>
                              {/each}
                              <tr>
                                <td><span class="wh-inline-429482632af7">TOTAL</span></td>
                                <td><div class="wh-inline-a30033456d9a"></div></td>
                                <td><div class="wh-inline-a30033456d9a"></div></td>
                                <td>
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched3TaxWheldTotal" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched3PenTotal" class="iceInpTxt-dis wh-inline-814fd7bc6f1a wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched3Total" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td class="tblFormTd"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-81ec95f53f2d">
                            <tbody><tr>
                                <td class="wh-inline-36fe9f8cef2e">
                                  <span class="wh-inline-dd2eceacf41a">Schedule 4</span></td>
                                <td class="wh-inline-52ca25a48a95"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000"><span class="wh-inline-97f71f169000"><span class="wh-inline-97f71f169000"><span class="wh-inline-97f71f169000"><span class="wh-inline-cb3a2164388b"><b>R e m i t t a n c e   p e r   B
                                                I R   F o r m   N o.   1 6 0 3</b></span></span><span class="wh-inline-6d319e71fe1f"></span></span><span class="wh-inline-6d319e71fe1f"></span></span><span class="wh-inline-6d319e71fe1f"></span></span>
                                  </div></td>
                              </tr>
                            </tbody>
                          </table></td>
                      </tr>
                      <tr>
                        <td class="tblFormTd"><table border="1" cellpadding="0" cellspacing="0" class="wh-inline-ad69cf1449f4">
                            <tbody><tr>
                                <td class="wh-inline-659bd98a351c"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">QUARTER</span>
                                  </div></td>
                                <td class="wh-inline-804fbba4d96f"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">DATE OF REMITTANCE</span>
                                  </div></td>
                                <td class="wh-inline-5254b838b673"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">NAME OF BANK/BANK CODE/ROR NO., IF ANY</span>
                                  </div></td>
                                <td class="wh-inline-3eb7d6ae40ca"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TAXES WITHHELD</span>
                                  </div></td>
                                <td class="wh-inline-827e7a1ba5cb"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">PENALTIES</span>
                                  </div></td>
                                <td class="wh-inline-827e7a1ba5cb"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TOTAL AMOUNT REMITTED</span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">1ST QTR</span></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604cf:txtSched4Date1" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-13" maxlength={10} size={13} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604cf:txtSched4BankVal1" class="iceInpTxt wh-source-size-20" maxlength={50} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TaxWheld1" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4Pen1" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TotalAmt1" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">2ND QTR</span></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604cf:txtSched4Date2" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-13" maxlength={10} size={13} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604cf:txtSched4BankVal2" class="iceInpTxt wh-source-size-20" maxlength={50} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TaxWheld2" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4Pen2" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TotalAmt2" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">3RD QTR</span></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604cf:txtSched4Date3" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-13" maxlength={10} size={13} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604cf:txtSched4BankVal3" class="iceInpTxt wh-source-size-20" maxlength={50} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TaxWheld3" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4Pen3" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TotalAmt3" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">4TH QTR</span></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604cf:txtSched4Date4" class="iceInpTxt wh-inline-44a37b9dfcd5 wh-source-size-13" maxlength={10} size={13} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604cf:txtSched4BankVal4" class="iceInpTxt wh-source-size-20" maxlength={50} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TaxWheld4" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4Pen4" class="iceInpTxt wh-inline-98db7d6e7b28 wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                                <td><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TotalAmt4" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">TOTAL</span></td>
                                <td><div class="wh-inline-a30033456d9a"></div></td>
                                <td><div class="wh-inline-a30033456d9a"></div></td>
                                <td>
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4TaxWheldTotal" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4PenTotal" class="iceInpTxt-dis wh-inline-814fd7bc6f1a wh-source-size-20" maxlength={25} size={20} />
                                    </span>
                                  </div>
                                </td>
                                <td>
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604cf:txtSched4Total" class="iceInpTxt-dis wh-inline-c73f761e34af wh-source-size-20" maxlength={25} size={20} />
                                    </span>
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
                  <div class="imgClass wh-inline-99a93d625634">
                    <br />
                    <table data-print-section-divider="3" class="wh-inline-559974f42c24">
                      <colgroup><col class="wh-inline-be7269108542" />
                        <col class="wh-inline-be7269108542" />
                        <col class="wh-inline-be7269108542" />
                        <col class="wh-inline-be7269108542" />
                        <col class="wh-inline-f99c236f78b6" />
                        <col class="wh-inline-f99c236f78b6" />
                      </colgroup><tbody><tr>
                          <td colspan="5">We declare, under the penalties of perjury, that
                            this return has been made in good faith, verified by
                            us, and to the best of our knowledge and belief,
                            <br />is true and correct, pursuant to the
                            provisions of the National Internal Revenue Code, as
                            amended, and the regulations issued under authority
                            thereof.</td>
                          <td class="wh-inline-02c6c5e8e0da">Stamp of Receiving Office and
                            <br />Date of Receipt<br /></td>
                        </tr>
                        <tr>
                          <td colspan="4"><b>15</b>______________________________________________________________
                            <br />President/Vice President/Principal
                            Officer/Accredited Tax
                            <br />Agent/Authorized Representative/Taxpayer
                            <br />(Signature over printed Name)</td>
                          <td><b>16</b>___________________________
                            <br />Treasurer/Asst. Treasurer
                            <br />(Signature over printed Name)
                            <br />
                          </td>
                          <td class="wh-inline-02c6c5e8e0da" rowspan="3"> </td>
                        </tr>
                        <tr>
                          <td colspan="2">_____________________________________________
                            <br />Title/Position of Signatory</td>
                          <td colspan="2">_____________________________________________
                            <br />TIN of Signatory
                            <br /></td>
                          <td>___________________________
                            <br />Title/Position of the Signatory</td>
                        </tr>
                        <tr>
                          <td colspan="2">_____________________________________________
                            <br />Tax Agent Acc. No./ Atty's Roll No. (If
                            Applicable)</td>
                          <td>_________________
                            <br />Date of Issuance</td>
                          <td>_________________
                            <br />Date of Expiry</td>
                          <td>___________________________
                            <br />TIN of Signatory</td>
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
  </div>
  <ContinuationPages code="1604CF" {model} />
</article>
