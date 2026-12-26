<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import {
    numberedPrintMonths,
    printBindingRows,
    withholdingPrintFields,
  } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, select, values, zeroAmounts } = withholdingPrintFields("frm1604c:");
  export const printBindings: readonly PrintBinding[] = [
    ...blank("txtYear"),
    ...choices("amendedRtn", { "amendedRtn_1": "Y", "amendedRtn_2": "N" }, "amendedRtn_2"),
    ...values("0", "txtSheets"),
    ...blank("tinA", "tinB", "tinC", "branchCode"),
    { id: "rdoSelect", key: "frm1604c:txtRDOCode" },
    ...blank("registeredName", "registeredAddress", "zipCode"),
    ...choices("categoryAgent", { "categoryAgent_1": "P", "categoryAgent_2": "G" }),
    ...choices("topAgent", { "topAgent_1": "Y", "topAgent_2": "N" }, "topAgent_2"),
    ...blank("telephoneNumber"),
    { id: "txtEmail", fallback: "" },
    ...choices("releasedOfFunds", {
      "releasedOfFunds_1": "Y", "releasedOfFunds_2": "N",
    }, "releasedOfFunds_2"),
    select("txtRefMonth", "", { "00": "", ...numberedPrintMonths }),
    ...blank("txtRefDate", "txtRefYear"),
    ...zeroAmounts("txt12"),
    select("select13", "", { "00": "", ...numberedPrintMonths }),
    ...printBindingRows(1, 12, row => [
      ...blank(`txtSched1Date${row}`, `txtSched1BankVal${row}`, `txtTra${row}`),
      ...zeroAmounts(`txtSched1TaxWheld${row}`),
    ]),
    ...zeroAmounts("txtSched1TaxWheldTotal"),
    ...printBindingRows(1, 12, row =>
      zeroAmounts(`txtSched1Adj${row}`, `txtSched1Pen${row}`, `txtSched1TotalAmt${row}`),
    ),
    ...zeroAmounts("txtSched1AdjTotal", "txtSched1PenTotal", "txtSched1Total"),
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
    createWithholdingPrintModel("1604C", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1604C" aria-label="BIR Form 1604C print preview">
  <div class="withholding-print-page-content wh-page-1604c-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-1c3f32c4364c" id="wrapper">
      <div id="formPaper">
        <div id="mainContent">
          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-326fc4820d8f">
            <tbody><tr>
                <td>
                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-79658623c369">
                    <tbody><tr>
                        <td class="wh-inline-b2017271a05e">
                          <p>
                            <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" src="/forms/withholding/shared/bcs_new.png" width="80"/>
                          </p>
                        </td>
                        <td>
                          <p>
                            <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" height="50px" src="/forms/withholding/shared/header_logo.png" width="210"/>
                          </p>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td>
                  <table border="1" cellpadding="0" cellspacing="0" class="wh-inline-79658623c369 wh-eq-header">
                    <tbody><tr>
                        <td class="wh-inline-e797b9c9ddc0">
                          <span class="wh-inline-429482632af7">BIR Form No.</span>
                          <br /><span class="wh-inline-aec978eca301">1604-C</span>
                          <br /><span class="wh-inline-429482632af7">January 2018</span>
                          <br /><span class="wh-inline-ccf4a15a8876">Page 1</span>
                        </td>
                        <td class="wh-inline-62471ef2f05a">
                          <span class="wh-inline-aec978eca301">
                            Annual Information Return<br />
                            of Income Taxes Withheld on Compensation
                          </span>
                          <br /><span class="wh-inline-429482632af7">Enter all required information in CAPITAL LETTERS
                            using BLACK ink. Mark all applicable boxes with<br/>an "X". Two copies MUST be filed with the BIR and
                            one held by the Taxpayer.<br /></span>
                        </td>
                        <td class="wh-inline-bef36932d3a7">
                          <p>
                            <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" height="75px" src="/forms/withholding/1604-c/1604C_p1.png" width="220"/>
                          </p>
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
                                    <PrintText {model} id="frm1604c:txtYear" class="wh-source-size-5" maxlength={4} size={5} />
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
                                  <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669" id="frm1604c:j_id217">
                                    <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-cde08151d231">
                                      <tbody>
                                        <tr>
                                          <td><PrintCheck {model} type="radio" id="frm1604c:amendedRtn_1" /><span class="wh-inline-cb3a2164388b">Yes</span>
                                          </td>
                                          <td><PrintCheck {model} type="radio" id="frm1604c:amendedRtn_2" /><span class="wh-inline-cb3a2164388b">No</span></td>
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
                                <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached
                                    <PrintText {model} id="frm1604c:txtSheets" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} />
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-101c52ee640b">
                    <tbody><tr><td class="tblFormTdPart"></td></tr>
                      <tr>
                        <td class="tblFormTdPart">
                          <div class="wh-inline-a30033456d9a">
                            <span class="wh-inline-97f71f169000">
                              <b>Part I - Background Information</b></span>
                          </div>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-faaad7f8460d">
                            <tbody><tr>
                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">4</span></td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">Taxpayer Identification Number (TIN)
                                  </span>
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604c:tinA" class="wh-source-size-2" maxlength={3} size={2} />
                                    <PrintText {model} id="frm1604c:tinB" class="wh-source-size-2" maxlength={3} size={2} />
                                    <PrintText {model} id="frm1604c:tinC" class="wh-source-size-2" maxlength={3} size={2} />
                                    <PrintText {model} id="frm1604c:branchCode" class="wh-source-size-2" maxlength={5} size={2} />
                                  </span>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-007db826741b">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-d74bda6ec0e4">
                            <tbody><tr>
                                <td class="wh-inline-d5086c4e2b16"><span class="wh-inline-15663751d502">5</span><span class="wh-inline-cb3a2164388b">RDO Code
                                  </span></td>
                                <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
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
                        <td class="tblFormTd wh-inline-27659ec34293">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-dcf4578f1758">
                            <tbody><tr>
                                <td class="wh-inline-8ee9b0356bbd">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-cf754d2a0594">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">6</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Withholding Agent's Name (Last
                                            Name, First Name, Middle Name for
                                            Individuals OR Registered Name for
                                            Non-Individuals)</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-cf754d2a0594">
                                    <tbody><tr>
                                        <td class="wh-inline-92a868b58274">
                                        </td>
                                        <td><PrintText {model} id="frm1604c:registeredName" class="wh-source-size-125" maxlength={70} size={125} /></td>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-dd1e19e75217">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-15fcf86bdc29">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-15fcf86bdc29">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">7</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Registered Address (Indicate
                                            complete address. If branch,
                                            indicate the branch address. If the
                                            registered address is different form
                                            the current address, go to the RDO
                                            to update registered address by
                                            using BIR Form No. 1905)</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-15fcf86bdc29">
                                    <tbody><tr>
                                        <td class="wh-inline-92a868b58274">
                                        </td>
                                        <td><PrintText {model} id="frm1604c:registeredAddress" class="wh-source-size-85" maxlength={150} size={85} /></td>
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
                                <td><span class="wh-inline-4cf6c17959a7">7A</span><span class="wh-inline-cb3a2164388b">Zip Code</span></td>
                                <td>
                                  <div class="wh-inline-9cb088a595d0">
                                    <PrintText {model} id="frm1604c:zipCode" class="wh-source-size-12" maxlength={12} size={12} />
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
                        <td class="tblFormTd wh-inline-8339e723f6fb">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6472a62cf042">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6472a62cf042">
                                    <tbody><tr>
                                        <td class="wh-inline-57becd9072ec">
                                          <span class="wh-inline-4cf6c17959a7">8</span>
                                          <span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span>
                                        </td>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <fieldset class="wh-inline-3276beb56669" id="frm1604c:j_id392">
                                              <div class="wh-inline-69074f3d5ca3">
                                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2caa7af17aa4">
                                                  <tbody>
                                                    <tr>
                                                      <td><PrintCheck {model} type="radio" id="frm1604c:categoryAgent_1" />
                                                        <span class="wh-inline-cb3a2164388b">Private</span>
                                                      </td>
                                                      <td><PrintCheck {model} type="radio" id="frm1604c:categoryAgent_2" />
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
                        <td class="tblFormTd wh-inline-892deb538fda">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1ff0d3e4ade3">
                            <tbody><tr>
                                <td class="wh-inline-8f788499dc44"><span class="wh-inline-4cf6c17959a7">8A</span></td>
                                <td class="wh-inline-b78b0a434cc3"><span class="wh-inline-cb3a2164388b">If private, top withholding agent?</span></td>
                                <td class="wh-inline-04d4f857303d">
                                  <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669">
                                    <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-db846a8ca40f">
                                      <tbody>
                                        <tr>
                                          <td><PrintCheck {model} type="radio" id="frm1604c:topAgent_1" /><span class="wh-inline-cb3a2164388b">Yes</span>
                                          </td>
                                          <td><PrintCheck {model} type="radio" id="frm1604c:topAgent_2" /><span class="wh-inline-cb3a2164388b">No</span></td>
                                        </tr>
                                      </tbody>
                                    </table>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-ee18e890dfc1">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-ce4c277b9d6c">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-ce4c277b9d6c">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">9</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Contact Number</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-ce4c277b9d6c">
                                    <tbody><tr>
                                        <td class="wh-inline-92a868b58274">
                                        </td>
                                        <td><PrintText {model} id="frm1604c:telephoneNumber" /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-ee18e890dfc1">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-003b018b736f">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-d9a7f9a011a9">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">10</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Email Address</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-d9a7f9a011a9">
                                    <tbody><tr>
                                        <td class="wh-inline-92a868b58274">
                                        </td>
                                        <td><PrintText {model} id="txtEmail" class="emailClass wh-source-size-98" size={98} /></td>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f3eac4dbb036">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-8339e723f6fb">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6472a62cf042">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6472a62cf042">
                                    <tbody><tr>
                                        <td class="wh-inline-8c0d062b5bd9">
                                          <span class="wh-inline-4cf6c17959a7">11</span>
                                        </td>
                                        <td class="wh-inline-7c23c461658f">
                                          <span class="wh-inline-cb3a2164388b">In case of
                                            overwithholding/overremittance after
                                            the year-end adjustment on
                                            compensation, have you released the
                                            refunds to your employees?</span>
                                        </td>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <fieldset class="wh-inline-3276beb56669" id="frm1604c:j_id392">
                                              <div class="wh-inline-69074f3d5ca3">
                                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2341cf743652">
                                                  <tbody>
                                                    <tr>
                                                      <td>
                                                        <span class="wh-inline-429482632af7">
                                                          <PrintCheck {model} type="radio" id="frm1604c:releasedOfFunds_1" />
                                                          <span class="wh-inline-cb3a2164388b">Yes</span>
                                                        </span>
                                                      </td>
                                                      <td>
                                                        <span class="wh-inline-429482632af7">
                                                          <PrintCheck {model} type="radio" id="frm1604c:releasedOfFunds_2" />
                                                          <span class="wh-inline-cb3a2164388b">No</span>
                                                        </span>
                                                      </td>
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
                        <td class="tblFormTd wh-inline-892deb538fda">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1ff0d3e4ade3">
                            <tbody><tr>
                                <td class="wh-inline-8f788499dc44"><span class="wh-inline-4cf6c17959a7">11A</span></td>
                                <td class="wh-inline-b78b0a434cc3"><span class="wh-inline-cb3a2164388b">If yes, specify the date of refund
                                    (mm/dd/yyyy)</span></td>
                                <td class="wh-inline-04d4f857303d">
                                  <span class="wh-inline-cb3a2164388b">
                                    <span aria-label="txtRefMonth" class="iceSelOneMnu-dis labels wh-print-select" data-field-id="frm1604c:txtRefMonth" data-print-control="select" id="frm1604c:txtRefMonth">{model.text["frm1604c:txtRefMonth"] ?? ""}</span>
                                    <PrintText {model} id="frm1604c:txtRefDate" class="iceInpTxt-dis wh-source-size-2" maxlength={2} size={2} />
                                    <PrintText {model} id="frm1604c:txtRefYear" class="iceInpTxt-dis wh-source-size-4" maxlength={4} size={4} />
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
                        <td class="tblFormTd wh-inline-8339e723f6fb">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6472a62cf042">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6472a62cf042">
                                    <tbody><tr>
                                        <td class="wh-inline-8c0d062b5bd9">
                                          <span class="wh-inline-4cf6c17959a7">12</span>
                                        </td>
                                        <td>
                                          <span class="wh-inline-cb3a2164388b">Total Amount of Overremittance on
                                            Tax Withheld under Compensation
                                          </span>
                                        </td>
                                        <td>
                                          <span class="wh-inline-649b1ec8a1ed">
                                            <PrintText {model} id="frm1604c:txt12" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-17" maxlength={17} size={17} />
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
                        <td class="tblFormTd wh-inline-3709648fafb2">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1ff0d3e4ade3">
                            <tbody><tr>
                                <td class="wh-inline-e48c3e299fc0"><span class="wh-inline-4cf6c17959a7">13</span><span class="wh-inline-cb3a2164388b">Month of First Crediting of Overremittance
                                    (MM)</span></td>
                                <td class="wh-inline-69652284d042">
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <span aria-label="select13" class="iceSelOneMnu-dis labels wh-print-select" data-field-id="frm1604c:select13" data-print-control="select" id="frm1604c:select13">{model.text["frm1604c:select13"] ?? ""}</span>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-101c52ee640b">
                    <tbody><tr><td class="tblFormTdPart"></td></tr>
                      <tr>
                        <td class="tblFormTdPart">
                          <div class="wh-inline-a30033456d9a">
                            <span class="wh-inline-97f71f169000">
                              <b>Part II - Summary of Remittances per BIR Form
                                No. 1601-C</b></span>
                          </div>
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
                        <td class="tblFormTd">
                          <table border="1" cellpadding="0" cellspacing="0" class="wh-inline-605e5fd35839" id="tblPt2">
                            <tbody><tr>
                                <td class="wh-inline-2bf0f868d38c">
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">MONTH</span>
                                  </div>
                                </td>
                                <td class="wh-inline-96a5fafc8620">
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">DATE OF REMITTANCE (MM/DD/YYYY)</span>
                                  </div>
                                </td>
                                <td class="wh-inline-96a5fafc8620">
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">DRAWEE BANK/ BANK CODE/ AGENCY</span>
                                  </div>
                                </td>
                                <td class="wh-inline-96a5fafc8620">
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TRA/eROR/eAR NUMBER</span>
                                  </div>
                                </td>
                                <td class="wh-inline-96a5fafc8620">
                                  <div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TAXES WITHHELD</span>
                                  </div>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">JAN</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtSched1Date1" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604c:txtSched1BankVal1" class="iceInpTxt wh-source-size-25" maxlength={50} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtTra1" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TaxWheld1" class="iceInpTxt wh-inline-65ab22397fb5 wh-source-size-25" maxlength={25} size={25} />
                                  </span>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">FEB</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtSched1Date2" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604c:txtSched1BankVal2" class="iceInpTxt wh-source-size-25" maxlength={50} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtTra2" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TaxWheld2" class="iceInpTxt wh-inline-65ab22397fb5 wh-source-size-25" maxlength={25} size={25} />
                                  </span>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">MAR</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtSched1Date3" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604c:txtSched1BankVal3" class="iceInpTxt wh-source-size-25" maxlength={50} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtTra3" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TaxWheld3" class="iceInpTxt wh-inline-fb583c33805e wh-source-size-25" maxlength={25} size={25} />
                                  </span></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">APR</span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtSched1Date4" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span></td>
                                <td class="wh-inline-a30033456d9a"><span class="wh-inline-649b1ec8a1ed">
                                    <PrintText {model} id="frm1604c:txtSched1BankVal4" class="iceInpTxt wh-source-size-25" maxlength={50} size={25} />
                                  </span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-97f71f169000">
                                    <PrintText {model} id="frm1604c:txtTra4" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TaxWheld4" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-25" maxlength={25} size={25} />
                                  </span></td>
                              </tr>
                              {#each [5, 6, 7, 8, 9, 10, 11, 12] as row (row)}
                                <tr>
                                  <td><span class="wh-inline-429482632af7">{printMonths[row - 1]}</span></td>
                                  <td class="wh-inline-a30033456d9a"><span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604c:txtSched1Date{row}" class="iceInpTxt wh-inline-e21ee47d6a9e wh-source-size-25" maxlength={10} size={25} />
                                    </span></td>
                                  <td class="wh-inline-a30033456d9a"><span class="wh-inline-649b1ec8a1ed">
                                      <PrintText {model} id="frm1604c:txtSched1BankVal{row}" class="iceInpTxt wh-source-size-25" maxlength={50} size={25} />
                                    </span></td>
                                  <td class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">
                                      <PrintText {model} id="frm1604c:txtTra{row}" class="iceInpTxt wh-inline-e903ccf22225 wh-source-size-25" maxlength={10} size={25} />
                                    </span>
                                  </td>
                                  <td class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604c:txtSched1TaxWheld{row}" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-25" maxlength={25} size={25} />
                                    </span></td>
                                </tr>
                              {/each}
                              <tr>
                                <td><span class="wh-inline-429482632af7">TOTAL</span></td>
                                <td> </td>
                                <td> </td>
                                <td> </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TaxWheldTotal" class="iceInpTxt-dis wh-inline-66176b40dd0c wh-source-size-25" maxlength={25} size={25} />
                                  </span>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td class="tblFormTd">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-cf754d2a0594">
                            <tbody><tr>
                                <td>
                                  <span class="wh-inline-dd2eceacf41a">Continuation of Part II</span></td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td class="tblFormTd">
                          <table border="1" cellpadding="0" cellspacing="0" class="wh-inline-605e5fd35839" id="tblPt2_1">
                            <tbody><tr>
                                <td class="wh-inline-be93aa044c2c"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">MONTH</span>
                                  </div></td>
                                <td class="wh-inline-42854b233a00"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">ADJUSTMENT</span>
                                  </div></td>
                                <td class="wh-inline-42854b233a00"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">PENALTIES</span>
                                  </div></td>
                                <td class="wh-inline-42854b233a00"><div class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-97f71f169000">TOTAL AMOUNT REMITTED</span>
                                  </div></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">JAN</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1Adj1" class="iceInpTxt wh-inline-2f8afa906b5b wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1Pen1" class="iceInpTxt wh-inline-4a2c350afaf3 wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TotalAmt1" class="iceInpTxt-dis wh-inline-78f25bb9b8fc wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">FEB</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1Adj2" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1Pen2" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TotalAmt2" class="iceInpTxt-dis wh-inline-66176b40dd0c wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-429482632af7">MAR</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1Adj3" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1Pen3" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1TotalAmt3" class="iceInpTxt-dis wh-inline-66176b40dd0c wh-source-size-40" maxlength={25} size={40} />
                                  </span>
                                </td>
                              </tr>
                              {#each [4, 5, 6, 7, 8, 9, 10, 11, 12] as row (row)}
                                <tr>
                                  <td><span class="wh-inline-429482632af7">{printMonths[row - 1]}</span></td>
                                  <td class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604c:txtSched1Adj{row}" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-40" maxlength={25} size={40} />
                                    </span></td>
                                  <td class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604c:txtSched1Pen{row}" class="iceInpTxt wh-inline-73a2d4ef258f wh-source-size-40" maxlength={25} size={40} />
                                    </span></td>
                                  <td class="wh-inline-a30033456d9a">
                                    <span class="wh-inline-232ced7b40ab">
                                      <PrintText {model} id="frm1604c:txtSched1TotalAmt{row}" class="iceInpTxt-dis wh-inline-1f6fb462b274 wh-source-size-40" maxlength={25} size={40} />
                                    </span></td>
                                </tr>
                              {/each}
                              <tr>
                                <td><span class="wh-inline-429482632af7">TOTAL</span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1AdjTotal" class="iceInpTxt-dis wh-inline-66176b40dd0c wh-source-size-40" maxlength={25} size={40} />
                                  </span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1PenTotal" class="iceInpTxt-dis wh-inline-66176b40dd0c wh-source-size-40" maxlength={25} size={40} />
                                  </span></td>
                                <td class="wh-inline-a30033456d9a">
                                  <span class="wh-inline-232ced7b40ab">
                                    <PrintText {model} id="frm1604c:txtSched1Total" class="iceInpTxt-dis wh-inline-1f6fb462b274 wh-source-size-40" maxlength={25} size={40} />
                                  </span></td>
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
                  <div class="imgClass wh-inline-99a93d625634">
                    <table data-print-section-divider="3" border="1" cellpadding="0" cellspacing="0" class="wh-inline-2ee7cc988ada">
                      <tbody><tr>
                          <td class="wh-inline-22e9fe9f49b0" colspan="2">I/We declare, under the penalties of perjury that
                            this return, and all its attachments, has been made
                            in good faith, verified by me/us, and to the best of
                            my/our knowledge and belief, is true and correct,
                            pursuant to the provisions of the National Internal
                            Revenue Code, as amended, and the regulations issued
                            under authority thereof. Further I/We give my/our
                            consent to the processing of my/our information as
                            contemplated under the *Data Privacy Act of 2012
                            (R.A. No. 10173) for legitimate and lawful purposes.
                          </td>
                        </tr>
                        <tr class="wh-inline-22480bed8775">
                          <td class="wh-inline-04d4f857303d">
                            For Individual:</td>
                          <td class="wh-inline-04d4f857303d">
                            For Non-Individual:</td>
                        </tr>
                        <tr class="wh-inline-62c7b1cc0b82">
                          <td>Signature over Printed Name of Taxpayer/Authorized
                            Representative/Tax Agent<br />
                            <i>(Indicate Title/Designation and TIN)</i>
                          </td>
                          <td>Signature over Printed Name of President/Vice
                            Preident/Authorized Officer or Representative/Tax
                            Agent<br />
                            <i>(Indicate Title/Designation and TIN)</i>
                          </td>
                        </tr>
                        <tr> </tr></tbody>
                    </table>
                    <table border="1" cellpadding="0" cellspacing="0" class="wh-inline-49c7ab4b686d">
                      <tbody><tr><td class="wh-inline-245aee045aae">Tax Agent Accreditation No./ Attorney’s Roll No. <i>(if applicable)</i></td>
                          <td class="wh-inline-f99c236f78b6"></td>
                          <td class="wh-inline-2bf0f868d38c">Date of Issue <br /><i>(MM/DD/YYYY)</i></td>
                          <td class="wh-inline-f99c236f78b6"></td>
                          <td class="wh-inline-2bf0f868d38c">Date of Expiry <br /><i>(MM/DD/YYYY)</i></td>
                          <td class="wh-inline-f99c236f78b6"></td>
                        </tr></tbody>
                    </table>
                  </div></td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
  <ContinuationPages code="1604C" {model} />
</article>
