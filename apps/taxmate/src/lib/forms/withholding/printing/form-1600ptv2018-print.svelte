<script module lang="ts">
  import { monthlyTransactionPrintBindings } from "#lib/printing/withholding-print-bindings.ts";

  export const printBindings = monthlyTransactionPrintBindings("PT");
</script>

<script lang="ts">
  import PrintCheck from "./print-check.svelte";
  import ContinuationPages from "./continuation-pages.svelte";
  import PrintText from "./print-text.svelte";
  import { createWithholdingPrintModel } from "#lib/printing/withholding-print-model.ts";
  let { values }: { values: Record<string, string> } = $props();
  const model = $derived(
    createWithholdingPrintModel("1600PTv2018", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1600PTv2018" aria-label="BIR Form 1600PTv2018 print preview">
  <div class="withholding-print-page-content wh-page-1600ptv2018-1" data-source-page="1">
    <div id="formPaper" data-source-form-frame>
    <div class="noCellSpace wh-inline-9da1723ee825" id="Page1Content">
      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-0ee3c4c4ed4a">
        <tbody><tr>
            <td>
              <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6ff764e548dd">
                <tbody><tr>
                    <td>
                      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-cc956925421b">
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
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td>
              <table border="0" cellpadding="0" cellspacing="0" class="FormHeader wh-inline-0ee3c4c4ed4a">
                <tbody><tr>
                    <td>
                      <span class="FormHeader2">BIR Form No.<br /> </span><span class="FormHeader1 wh-inline-68475f995fc0">1600-PT</span><br />
                      <span class="FormHeader2">January 2018</span>
                      <br />
                      <span class="FormHeader2 wh-inline-68475f995fc0">Page 1</span>
                    </td>
                    <td class="wh-inline-c1768be119e1">
                      <span class="FormHeader1 wh-inline-68475f995fc0">Monthly Remittance Return</span><br />
                      <span class="FormHeader1 wh-inline-68475f995fc0">of Other Percentage Taxes Withheld</span><br />
                      <span class="FormHeader3 wh-inline-0fab5438359f">Enter all required information in CAPITAL LETTERS using
                        BLACK ink. Mark applicable boxes with an "X".<br />
                        Two copies MUST be filled with the BIR and one held by the
                        Taxpayer.</span>
                    </td>
                    <td>
                      <img alt="barcode" class="wh-inline-5fb46f7e6008" src="/forms/withholding/1600-pt/1600PTv2018_p1.png"/>
                      <span class="xsmallBold"> 1600-PT 01/18 P1</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td>
              <table cellpadding="0" cellspacing="0" class="tblForm wh-inline-0ee3c4c4ed4a">
                <tbody><tr>
                    <td class="RowSubTable wh-inline-3709648fafb2" colspan="4">
                      <table class="RowSubTable wh-inline-81a195c0a6e8">
                        <tbody><tr>
                            <td class="RowSubTable wh-inline-3709648fafb2">
                              <table class="RowSubTable wh-inline-0def080095fd">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">1</span>
                                      <span class="xsmall">For the month    (MM/20YY)</span>
                                    </td>
                                    <td colspan="3">
                                      <span aria-label="txtPg1I1Month" class="labels wh-print-select" data-field-id="frm1600PT:txtPg1I1Month" data-print-control="select" id="frm1600PT:txtPg1I1Month">{model.text["frm1600PT:txtPg1I1Month"] ?? ""}</span>
                                      <span class="small wh-inline-242d94fd65cf">/20</span>
                                      <PrintText {model} id="frm1600PT:txtPg1I1Year" class="wh-source-size-1" maxlength={2} size={1} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                            <td class="RowSubTable wh-inline-3709648fafb2">
                              <table class="RowSubTable wh-inline-0e31c555dba9">
                                <tbody><tr>
                                    <td class="Content" colspan="2">
                                      <span class="ContentBold">2</span>
                                      <span class="xsmall">Amended Return?</span>
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I2AmendedYes" class="styled" />
                                      Yes
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I2AmendedNo" class="styled" />
                                      No
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                            <td class="RowSubTable wh-inline-3709648fafb2">
                              <table class="RowSubTable wh-inline-8ae05f97f646">
                                <tbody><tr>
                                    <td class="Content" colspan="2">
                                      <span class="ContentBold">3</span>
                                      <span class="xsmall">Any Tax Withheld?</span>
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I3TaxWithheldYes" class="styled" />

                                      Yes
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I3TaxWithheldNo" class="styled" />
                                      No
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                            <td class="RowSubTable wh-inline-3709648fafb2">
                              <table class="RowSubTable wh-inline-56cca1e64ebc">
                                <tbody><tr>
                                    <td class="Content">
                                      <span class="ContentBold">4</span>
                                      <span class="xsmall">Number of     Sheet/s Attached</span>
                                    </td>
                                    <td class="wh-inline-a30033456d9a">
                                      <PrintText {model} id="frm1600PT:txtPg1I4NoOfSheets" class="wh-inline-62c7b1cc0b82 wh-source-size-1" maxlength={2} size={1} />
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
                    <td class="tblFormTdPart wh-inline-261df5a44a38">
                      <table class="ContentHeader wh-inline-6cf195dfe548">
                        <tbody><tr>
                            <td class="wh-inline-afe9c6ec456f">
                              <div class="wh-inline-a30033456d9a">
                                <span class="wh-inline-4cf6c17959a7">Part I - Background Information
                                </span>
                              </div>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td class="RowSubTable" colspan="5">
                      <span class="ContentBold">5</span>
                      <span class="small">Taxpayer Identification Number (TIN)</span>
                      <input class="wh-source-size-4" aria-label="txtPg1TIN1" data-field-id="frm1600PT:txtPg1TIN1" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1TIN1" readonly size="4" value={model.text["frm1600PT:txtPg1TIN1"] ?? ""}>
                      <span class="xlarge">-</span>
                      <input class="wh-source-size-4" aria-label="txtPg1TIN2" data-field-id="frm1600PT:txtPg1TIN2" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1TIN2" readonly size="4" value={model.text["frm1600PT:txtPg1TIN2"] ?? ""}>
                      <span class="xlarge">-</span>
                      <input class="wh-source-size-4" aria-label="txtPg1TIN3" data-field-id="frm1600PT:txtPg1TIN3" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1TIN3" readonly size="4" value={model.text["frm1600PT:txtPg1TIN3"] ?? ""}>
                      <span class="xlarge">-</span>
                      <input class="wh-source-size-4" aria-label="txtPg1TIN4" data-field-id="frm1600PT:txtPg1TIN4" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1TIN4" readonly size="4" value={model.text["frm1600PT:txtPg1TIN4"] ?? ""}>

                      <span class="ContentBold">6</span>
                      <span class="small">RDO Code</span>
                      <input aria-label="txtPg1I6RDO" class="wh-inline-5d0c6b19a115" data-field-id="frm1600PT:txtPg1I6RDO" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1I6RDO" readonly type="text" value={model.text["frm1600PT:txtPg1I6RDO"] ?? ""}/>
                      <div class="wh-inline-a9f3ac8032a0" data-field-id="rdoContainer" id="rdoContainer">
                        {model.text["rdoContainer"] ?? ""}
                      </div>
                    </td>
                  </tr>
                  <tr>
                    <td class="RowSubTable" colspan="5">
                      <table class="RowSubTable wh-inline-81a195c0a6e8">
                        <tbody><tr>
                            <td>
                              <span class="ContentBold">7</span>
                              <span class="small">Withholding Agent's Name</span>
                              <span class="xsmallItalic">(Last Name, First Name, Middle Name for
                                Individuals OR Registered Name for
                                Non-Individuals)</span>
                            </td>
                          </tr>
                          <tr>
                            <td><PrintText {model} id="frm1600PT:txtPg1Pt1I7WithholdingAgentsName" class="wh-inline-81ac1b266f21" maxlength={60} /></td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td class="RowSubTable" colspan="1">
                      <table class="RowSubTable wh-inline-81a195c0a6e8">
                        <tbody><tr>
                            <td>
                              <span class="ContentBold">8</span>
                              <span class="small">Registered Address</span>
                              <span class="xxsmallItalic wh-inline-3115fb736f6a">(Indicate complete address. If branch, indicate
                                the branch address. If the registered address is
                                different from the current address, go to the
                                RDO to update registered address by using BIR
                                Form No. 1905)</span>
                            </td>
                          </tr>
                          <tr>
                            <td><PrintText {model} id="frm1600PT:txtPg1Pt1I8RegisteredAddress" class="wh-inline-81ac1b266f21" maxlength={80} /></td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td colspan="1">
                      <table class="wh-inline-dba48f7afc33">
                        <tbody><tr> </tr></tbody>
                      </table>
                      <table class="wh-inline-3a11ec522262">
                        <tbody><tr>
                            <td class="RowSubTable wh-inline-50b3c1e97946">
                              <PrintText {model} id="frm1600PT:txtPg1Pt1I8RegisteredAddress2" class="wh-inline-7744d51241f9" maxlength={80} />
                              <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-0ac5a156bb02"></table>
                            </td>
                            <td class="RowSubTable wh-inline-afe9c6ec456f" colspan="3">
                              <table class="RowSubTable wh-inline-f59ca94c60a8">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold"> 8A</span>
                                      <span class="small">Zip code</span>
                                    </td>
                                    <td class="wh-inline-a65f895db221">
                                      <input aria-label="txPg1I8ZipCode" class="wh-inline-62c7b1cc0b82" data-field-id="frm1600PT:txPg1I8ZipCode" data-print-control="text" data-print-value="" id="frm1600PT:txPg1I8ZipCode" readonly size="4 " type="text" value={model.text["frm1600PT:txPg1I8ZipCode"] ?? ""}>
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </td></tr>
                  <tr>
                    <td colspan="1">
                      <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3a11ec522262">
                        <tbody><tr>
                            <td class="RowSubTable wh-inline-d5519c22ddc2" colspan="1">
                              <table class="RowSubTable wh-inline-fc448a2aafec">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">9</span>
                                      <span class="small">Contact Number</span>
                                    </td>
                                    <td>
                                      <input class="wh-source-size-40" aria-label="txtPg1Pt1I9ContactNumber" data-field-id="frm1600PT:txtPg1Pt1I9ContactNumber" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1Pt1I9ContactNumber" maxlength="25" readonly size="40" value={model.text["frm1600PT:txtPg1Pt1I9ContactNumber"] ?? ""}>
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                            <td class="RowSubTable wh-inline-212e7bbc2a99">
                              <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-28830c9012f3">
                                <tbody><tr>
                                    <td class="wh-inline-3ac4f0189ca6">
                                      <span class="ContentBold">10</span>
                                      <span class="small">Category of Withholding Agent</span>
                                    </td>
                                    <td class="wh-inline-ffed82f78ef3">
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I10CategoryofWthholdAgentPriv" class="styled" />
                                      Private   
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I10CategoryofWthholdAgentGovt" class="styled" />
                                      Government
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
                    <td colspan="1">
                      <span class="ContentBold">11</span>
                      <span class="small">Email Address </span>
                      <input aria-label="txtPg1Pt1I11Email" class="wh-inline-90385b1c10b8 wh-source-size-112" data-field-id="frm1600PT:txtPg1Pt1I11Email" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1Pt1I11Email" maxlength="112" readonly size="112" value={model.text["frm1600PT:txtPg1Pt1I11Email"] ?? ""}>
                    </td>
                  </tr>
                  <tr>
                    <td colspan="1">
                      <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3a11ec522262">
                        <tbody><tr>
                            <td class="RowSubTable wh-inline-5cf47916efc5">
                              <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a5f179410c13">
                                <tbody><tr>
                                    <td class="wh-inline-6b54c08d76b2">
                                      <span class="ContentBold">12</span>
                                      <span class="small">Are you availing of tax relief under
                                             Special Law or International Tax
                                        Treaty?</span>
                                    </td>
                                    <td class="wh-inline-a5f485bd3adc">
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I12TaxReliefYes" class="styled" />
                                      Yes   
                                      <PrintCheck {model} type="radio" id="frm1600PT:rdoPg1I12TaxReliefNo" class="styled" />
                                      No
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                            <td class="RowSubTable wh-inline-c036e6f5ab93" colspan="1">
                              <table class="RowSubTable wh-inline-4d67f00c66d5">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">12A</span>
                                      <span class="small">If Yes, specify</span>
                                    </td>
                                    <td>
                                      <input class="wh-source-size-45" aria-label="txtPg1Pt1I12TaxReliefSpec" data-field-id="frm1600PT:txtPg1Pt1I12TaxReliefSpec" data-print-control="text" data-print-value="" id="frm1600PT:txtPg1Pt1I12TaxReliefSpec" maxlength="100" readonly size="45" value={model.text["frm1600PT:txtPg1Pt1I12TaxReliefSpec"] ?? ""}>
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
                    <td class="RowSubTable" colspan="5">
                      <table class="RowSubTable wh-inline-81a195c0a6e8">
                        <tbody><tr>
                            <td class="tblFormTdPart wh-inline-261df5a44a38">
                              <table class="RowSubTable wh-inline-6f8940345139">
                                <tbody><tr>
                                    <td class="wh-inline-afe9c6ec456f">
                                      <div class="wh-inline-a30033456d9a">
                                        <span class="wh-inline-4cf6c17959a7">PART II - Computation of Tax</span>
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
                      <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3a11ec522262">
                        <tbody><tr>
                            <td class="tblFormTd wh-inline-3709648fafb2">
                              <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-bf86e2b2ab3e" id="tblPartIIComputeTax">
                                <thead>
                                  <tr>
                                    <td class="wh-inline-a884a4318caf"><span class="wh-inline-e2d359fdda59"><a id="btnAddATCPartII">ATC</a></span></td>
                                    <td class="wh-inline-c79c3d5ac5e4"><span class="wh-inline-e2d359fdda59">Tax base
                                      </span></td>
                                    <td class="wh-inline-a884a4318caf"><span class="wh-inline-e2d359fdda59">Tax Rate</span></td>
                                    <td class="wh-inline-c79c3d5ac5e4"><span class="wh-inline-dd2eceacf41a">Tax Withheld</span></td>
                                  </tr>
                                </thead>
                                <tbody id="tbodyComputeTax">{#each model.atcRows as row, index (row.id)}<tr>{#each row.cells as cell, cellIndex (cell.id)}<td>{#if cellIndex === 0}{index + 13}
                                          {/if}<input type="text" readonly aria-label={cell.id} class={["wh-inline-905008530ca9 wh-source-size-20", "wh-inline-505b613e7130", "wh-inline-905008530ca9 wh-source-size-20", "wh-inline-6ba3f1fb8968"][cellIndex]} size={[20, 20, 20, 20][cellIndex]} data-print-control="text" data-print-value data-field-id={cell.id} id={cell.id} value={cell.value} />{#if cellIndex === 2}%{/if}</td>{/each}</tr>{/each}</tbody>
                                <tfoot id="tfootComputeTax">
                                  <tr>
                                    <td colspan="4">
                                      <div class="wh-inline-9993df54d511" id="lblOtherTax">
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-298c56dc6254">
                                          <tbody><tr>
                                              <td class="wh-inline-d28ea6934f79"><span><span class="wh-inline-dd2eceacf41a"><a id="btnOtherTax">Other Selected ATC</a></span></span></td>
                                              <td><PrintText {model} id="frm1600PT:txtTotalOtherTax" class="wh-inline-3cb524aa7aee" /></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </div>
                                    </td>
                                  </tr>
                                </tfoot>
                              </table>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <table class="wh-inline-81a195c0a6e8">
                        <tbody><tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">18</span>
                                      <span>Total Taxes Withheld</span>
                                      <span class="xsmallItalic">(Sum of Items 13 to 17)</span>
                                    </td>
                                    <td class="ContentRight">
                                      <PrintText {model} id="frm1600PT:txtPg1P2I18TotTaxWithheld" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">19</span>
                                      <span>Less: Taxes Remitted in Return
                                        Previously Filed, if this is an Amended
                                        Return</span>
                                    </td>
                                    <td class="ContentRight">
                                      <PrintText {model} id="frm1600PT:txtPg1P2I19TaxRemittedInRtrn" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">20</span>
                                      <span>Other Payments Made</span>
                                      <span class="xsmallItalic">(attach proof)</span>
                                    </td>
                                    <td class="ContentRight">
                                      <PrintText {model} id="frm1600PT:txtPg1P2I20OthrPymntsMade" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">21</span>
                                      <span>Total Tax Payments Made</span>
                                      <span class="xsmallItalic">(Sum of Items 19 &amp; 20)</span>
                                    </td>
                                    <td class="ContentRight">
                                      <PrintText {model} id="frm1600PT:txtPg1P2I21TotTaxPymntsMade" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">22</span>
                                      <span class="ContentBold">Tax Still Due</span>/(Overremittance)
                                      <span class="xsmallItalic">(Item 18 Less Item 21)</span>
                                    </td>
                                    <td class="ContentRight">
                                      <PrintText {model} id="frm1600PT:txtPg1P2I22TaxStillDueOverremit" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      Add: Penalties      
                                      <span class="ContentBold">23</span>
                                      <span>Surcharge</span>
                                    </td>
                                    <td class="ContentRight"><PrintText {model} id="frm1600PT:txtPg1P2I23Surcharge" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} /></td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">24</span>
                                      <span>Interest</span>
                                    </td>
                                    <td class="ContentRight"><PrintText {model} id="frm1600PT:txtPg1P2I24Interest" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} /></td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">25</span>
                                      <span>Compromise</span>
                                    </td>
                                    <td class="ContentRight"><PrintText {model} id="frm1600PT:txtPg1P2I25Compromise" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} /></td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">26</span>
                                      <span>Total Penalties</span>
                                      <span class="xsmallItalic">(Sum of Items 23 to 25)</span>
                                    </td>
                                    <td class="ContentRight"><PrintText {model} id="frm1600PT:txtPg1P2I26TotPenalties" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} /></td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="ContentBold">27</span>
                                      <span class="ContentBold">TOTAL AMOUNT STILL DUE</span>/(Overremittance)
                                      <span class="xsmallItalic">(Sum of Items 22 and 26)</span>
                                    </td>
                                    <td class="ContentRight">
                                      <PrintText {model} id="frm1600PT:txtPg1P2I27TotAmtStillDueOverremit" class="wh-inline-386bb5d6139a wh-source-size-40" maxlength={20} size={40} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                      <table class="wh-inline-81a195c0a6e8">
                        <tbody><tr>
                            <td class="tblFormTd" colspan="3">
                              <table class="wh-inline-028e56601406">
                                <tbody><tr>
                                    <td colspan="3"><span class="wh-inline-97f71f169000">
                                        If overremittance, apply for tax refund
                                        using BIR Form No. 1914 (Application for
                                        Tax Credits / Refunds).</span></td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="4">
                              <table data-print-section-divider="2" class="RowSubTableBorder wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td class="BorderTD" colspan="4">
                                      <span class="xxsmall">I/We declare under the penalties of
                                        perjury that this return and all its
                                        attachments, have been made in good
                                        faith, verified by me/us, and to the
                                        best of my/our knowledge and belief, is
                                        true and correct, pursuant to the
                                        provisions of the National Internal
                                        Revenue Code, as amended, and the
                                        regulations issued under authority
                                        thereof. Furthur, I/we give my/our
                                        consent to the processing of my/our
                                        information as contemplated under the
                                        "Data Privacy Act of 2012 (R.A. No.
                                        10173) for legitimate and lawful
                                        purposes.</span>
                                      <span class="xxsmallItalic">(If Authorized Representative, attach
                                        authorization letter)</span>
                                    </td>
                                  </tr>
                                  <tr>
                                    <td class="wh-inline-df06e86bdad2">
                                      <span class="xsmall">For Individual:</span>
                                      <PrintText {model} id="frm1600PT:txtPg1Pt4Indiv" class="wh-inline-b05a6885cb8b" maxlength={255} />
                                    </td>
                                    <td class="wh-inline-df06e86bdad2">
                                      <span class="xsmall">For Non-Individual:</span>
                                      <PrintText {model} id="frm1600PT:txtPg1Pt4NonIndiv" class="wh-inline-b05a6885cb8b" maxlength={255} />
                                    </td>
                                  </tr>
                                  <tr>
                                    <td class="BorderTD wh-inline-63e94b63113d">
                                      <span class="xsmall">Signature over Printed Name of
                                        Taxpayer/Authorized Representative/Tax
                                        Agent</span>
                                      <span class="xxsmall">(Indicate Title/Designation and TIN)</span>
                                    </td>
                                    <td class="BorderTD wh-inline-63e94b63113d">
                                      <span class="xsmall">Signature over Printed Name of
                                        President/Vice President/Authorized
                                        Officer or Representative/Tax Agent</span>
                                      <span class="xxsmall">(Indicate Title/Designation and TIN)</span>
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td colspan="3">
                              <table class="RowSubTableBorder wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td>
                                      <span class="xxsmall">Tax Agent Accrediation No. /Attorney's
                                        Roll No. (if applicable)</span>
                                      <PrintText {model} id="frm1600PT:txtPg1Pt4TaxAcredNo" class="wh-source-size-15" maxlength={255} size={15} />
                                    </td>
                                    <td>
                                      <span class="xxsmall">Date of Issue (DD/MM/YYYY/)</span>
                                      <PrintText {model} id="frm1600PT:txtPg1Pt4DateOfIssue" class="wh-source-size-15" maxlength={255} size={15} />
                                    </td>
                                    <td>
                                      <span class="xxsmall">Date of Expiry (DD/MM/YYYY/)</span>
                                      <PrintText {model} id="frm1600PT:txtPg1Pt4DateOfExpiry" class="wh-source-size-15" maxlength={255} size={15} />
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td class="RowSubTable" colspan="5">
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td class="tblFormTdPart wh-inline-261df5a44a38" colspan="5">
                                      <div class="wh-inline-a30033456d9a">
                                        <span class="wh-inline-4cf6c17959a7">Part III - Details of Payment
                                        </span>
                                      </div>
                                    </td>
                                  </tr>
                                  <tr>
                                    <td class="wh-inline-228b4610be59" colspan="1"><span class="smallBold">Particulars</span></td>
                                    <td class="wh-inline-ad3a1cce95f6" colspan="1">
                                      <span class="xxsmallBold">Drawee Bank/<br />
                                        Agency</span>
                                    </td>
                                    <td class="wh-inline-228b4610be59" colspan="1"><span class="smallBold">Number</span></td>
                                    <td class="wh-inline-edf8a46da083" colspan="1">
                                      <span class="smallBold">Date</span>
                                      <span class="smallItalic">(MM/DD/YYYY)</span>
                                    </td>
                                    <td class="wh-inline-edf8a46da083" colspan="1"><span class="smallBold">Amount</span></td>
                                  </tr>
                                  <tr>
                                    <td class="wh-inline-62d30f373b1e" colspan="1">
                                      <span class="smallBold">28</span>
                                      <span class="xsmall">Cash/Bank Debit Memo</span>
                                    </td>
                                    <td class="wh-inline-f7d5f529256d" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I28CashC1" class="wh-inline-7d7091035e0a" maxlength={8} /></td>
                                    <td class="wh-inline-62d30f373b1e" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I28CashC2" class="wh-inline-0c3cc0c26807" maxlength={16} /></td>
                                    <td class="wh-inline-d1fc33d7f2e6" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I28Date" class="wh-source-size-20" maxlength={10} size={20} /></td>
                                    <td class="wh-inline-5a985e56a3d5" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I28CashC3" class="wh-inline-4a6e4644cae0" maxlength={20} /></td>
                                  </tr>
                                  <tr>
                                    <td class="wh-inline-62d30f373b1e" colspan="1">
                                      <span class="smallBold">29</span>
                                      <span class="small">Check</span>
                                    </td>
                                    <td class="wh-inline-f7d5f529256d" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I29CheckC1" class="wh-inline-7d7091035e0a" maxlength={8} /></td>
                                    <td class="wh-inline-62d30f373b1e" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I29CheckC2" class="wh-inline-0c3cc0c26807" maxlength={16} /></td>
                                    <td class="wh-inline-ff74cda14f25" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I29Date" class="wh-source-size-20" maxlength={10} size={20} /></td>
                                    <td class="wh-inline-5a985e56a3d5" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I29CheckC3" class="wh-inline-4a6e4644cae0" maxlength={20} /></td>
                                  </tr>
                                  <tr>
                                    <td class="wh-inline-62d30f373b1e" colspan="1">
                                      <span class="smallBold">30</span>
                                      <span class="small">Tax Debit Memo</span>
                                    </td>
                                    <td class="wh-inline-f7d5f529256d" colspan="1">
                                    </td>
                                    <td class="wh-inline-62d30f373b1e" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I30TaxDebitC2" class="wh-inline-0c3cc0c26807" maxlength={16} /></td>
                                    <td class="wh-inline-d1fc33d7f2e6" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I30Date" class="wh-source-size-20" maxlength={10} size={20} /></td>
                                    <td class="wh-inline-5a985e56a3d5" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I30TaxDebitC3" class="wh-inline-4a6e4644cae0" maxlength={20} /></td>
                                  </tr>
                                  <tr>
                                    <td colspan="5">
                                      <span class="smallBold">31</span>
                                      <span class="small">Others</span>
                                      <span class="xsmallItalic">
                                        (specify)</span>
                                    </td>
                                  </tr>
                                  <tr>
                                    <td class="wh-inline-62d30f373b1e" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I31OthersC1" class="wh-inline-7d7091035e0a" maxlength={10} /></td>
                                    <td class="wh-inline-f7d5f529256d" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I31OthersC2" class="wh-inline-7d7091035e0a" maxlength={8} /></td>
                                    <td class="wh-inline-62d30f373b1e" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I31OthersC3" class="wh-inline-0c3cc0c26807" maxlength={16} /></td>
                                    <td class="wh-inline-d1fc33d7f2e6" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I31Date" class="wh-source-size-20" maxlength={10} size={20} /></td>
                                    <td class="wh-inline-5a985e56a3d5" colspan="1"><PrintText {model} id="frm1600PT:txtPg1Pt3I31OthersC4" class="wh-inline-4a6e4644cae0" maxlength={20} /></td>
                                  </tr>
                                </tbody>
                              </table>
                            </td>
                          </tr>
                          <tr>
                            <td>
                              <table class="RowSubTable wh-inline-32a05c30a1d2">
                                <tbody><tr>
                                    <td class="wh-inline-120dc535697f">
                                      <table class="RowSubTable wh-inline-9e4fa37ad723">
                                        <tbody><tr>
                                            <td>
                                              <span class="xsmall">Machine Validation / Revenue
                                                Official Receipt Details</span>
                                              <span class="xsmallItalic">(if not filed with an
                                                Authorized Agent Bank)</span>
                                            </td>
                                          </tr>
                                        </tbody>
                                      </table>
                                    </td>
                                    <td class="wh-inline-e2c5573ce81c">
                                      <table class="RowSubTable wh-inline-928454b7fcc8">
                                        <tbody><tr>
                                            <td>
                                              <span class="xsmallItalic">Stamp of Receiving Office/AAB
                                                and Date of Receipt<br />
                                                (RO's Signature/Bank Teller's Initial)</span>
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
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
      </div>
  </div>
  <div class="withholding-print-page-content wh-page-1600ptv2018-2" data-source-page="2">
    <div id="formPaper" data-source-form-frame>
    <div class="noCellSpace wh-inline-41b262cb38b5" id="Page2Content">
      <div class="SubPageDiv">
        <table class="FormHeader wh-inline-0ee3c4c4ed4a">
          <tbody><tr>
              <td>
                <span class="FormHeader2">BIR Form No.<br /></span>
                <span class="FormHeader1 wh-inline-68475f995fc0">1600-PT</span><br />
                <span class="FormHeader2">January 2018</span>
                <span class="FormHeader2 wh-inline-68475f995fc0">Page 2</span>
              </td>
              <td class="wh-inline-dcd19df6c0d0">
                <span class="FormHeader1 wh-inline-68475f995fc0">Monthly Remittance Returns</span>
                <span class="FormHeader1 wh-inline-68475f995fc0">of Other Percentage Taxes Withheld</span>
              </td>
              <td>
                <img alt="barcode" class="wh-inline-5fb46f7e6008" src="/forms/withholding/1600-pt/1600PTv2018_p2.png"/>
                <span class="xsmall"><br />
                                                       1600-PT 01/18 P2</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <table class="tblForm wh-inline-5de3708b1c06">
        <tbody><tr>
            <td>
              <div class="SubPageDiv">
                <table class="RowSubTable, tblForm wh-inline-0ee3c4c4ed4a">
                  <tbody><tr>
                      <td class="style1"><span class="smallBold">TIN</span></td>
                      <td class="style2 wh-inline-73554c7a4248"><span class="smallBold">Withholding Agent's Name</span></td>
                    </tr>
                    <tr>
                      <td class="wh-inline-d9f8b596c968">
                        <PrintText {model} id="frm1600PT:txtPg2TinC1" class="wh-source-size-4" maxlength={3} size={4} />
                        <PrintText {model} id="frm1600PT:txtPg2TinC2" class="wh-source-size-4" maxlength={3} size={4} />
                        <PrintText {model} id="frm1600PT:txtPg2TinC3" class="wh-source-size-4" maxlength={3} size={4} />
                        <PrintText {model} id="frm1600PT:txtPg2TinC4" class="wh-source-size-4" maxlength={5} size={4} />
                      </td>
                      <td class="wh-inline-dce2145c66a2"><PrintText {model} id="frm1600PT:txtPg2RegisteredName" class="wh-inline-d9dd516c9cca" /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div id="Part4to5">
                <div class="SubPageDiv">
                  <table class="RowSubTable wh-inline-c983fe83f7f4">
                    <tbody><tr>
                        <td class="tblFormTdPart wh-inline-8a0f413f23c4" colspan="1">
                          <span class="smallBold">
                            Schedule 1 - Monthly Alphalist of Payees from Whom
                            Taxes were Withheld</span>
                          <span class="xxsmallItalic">(format only) (Submit in electronic attachment for
                            eFPS or email to                     
                                                                     
                                                                     
                                                                     
                                                
                                              esubmission@bir.gov.ph)</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="RowSubTable, tblForm wh-inline-0ee3c4c4ed4a">
                    <tbody><tr>
                        <td class="wh-inline-4266f877fcdf"><span class="xsmall">Seq. No.(1)</span></td>
                        <td class="wh-inline-59a79503c2dd"><span class="xsmall">TIN(2)</span></td>
                        <td class="wh-inline-364aebeb93e3">
                          <span class="xxsmall">Name of Payees(Last Name, First Name, Middle Name
                            for Individual)/(Registered Name for Non-Individual)</span>
                          <span class="xsmall">(3)</span>
                        </td>
                        <td class="wh-inline-3bba595850ee"><span class="xsmall">ATC(4)</span></td>
                        <td class="wh-inline-8e50afe5e647"><span class="xsmall">Amount of IncomePayment(5)</span></td>
                        <td class="wh-inline-0ac3ce967520"><span class="xsmall">Tax Rate(6)</span></td>
                        <td class="wh-inline-65c583c3e0a8"><span class="xsmall">Amount of Tax Withheld(7) = (5x6)</span></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-078faed31491">
                    <tbody><tr>
                        <td class="wh-inline-fb577bdea42f"><PrintText {model} id="frm1600PT:Pg2Sc1SeqNo1" class="wh-inline-fd4b3b73717a" maxlength={20} /></td>
                        <td class="wh-inline-aa4cf70b8b5c"><PrintText {model} id="frm1600PT:Pg2Sc1TIN1" class="wh-inline-3e000522285a" maxlength={14} /></td>
                        <td class="wh-inline-c951f648577b"><PrintText {model} id="frm1600PT:Pg2Sc1Name1" class="wh-inline-596e862fad34" maxlength={40} /></td>
                        <td class="wh-inline-020f4e97bcda"><PrintText {model} id="frm1600PT:Pg2Sc1ATC1" class="wh-inline-6d37e5352466" maxlength={5} /></td>
                        <td class="wh-inline-9cf38611e7dd"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfIncPmt1" class="wh-inline-6e1aa182bce1" maxlength={25} /></td>
                        <td class="wh-inline-d854b698a2e2"><PrintText {model} id="frm1600PT:Pg2Sc1TaxRate1" class="wh-inline-6d37e5352466" maxlength={6} /></td>
                        <td class="wh-inline-c9afbbf77ef8"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfTxWthhld1" class="wh-inline-02de42c343bb" maxlength={25} /></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-078faed31491">
                    <tbody><tr>
                        <td class="wh-inline-fb577bdea42f"><PrintText {model} id="frm1600PT:Pg2Sc1SeqNo2" class="wh-inline-fd4b3b73717a" maxlength={20} /></td>
                        <td class="wh-inline-aa4cf70b8b5c"><PrintText {model} id="frm1600PT:Pg2Sc1TIN2" class="wh-inline-3e000522285a" maxlength={14} /></td>
                        <td class="wh-inline-c951f648577b"><PrintText {model} id="frm1600PT:Pg2Sc1Name2" class="wh-inline-596e862fad34" maxlength={40} /></td>
                        <td class="wh-inline-020f4e97bcda"><PrintText {model} id="frm1600PT:Pg2Sc1ATC2" class="wh-inline-6d37e5352466" maxlength={5} /></td>
                        <td class="wh-inline-9cf38611e7dd"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfIncPmt2" class="wh-inline-6e1aa182bce1" maxlength={25} /></td>
                        <td class="wh-inline-d854b698a2e2"><PrintText {model} id="frm1600PT:Pg2Sc1TaxRate2" class="wh-inline-6d37e5352466" maxlength={6} /></td>
                        <td class="wh-inline-c9afbbf77ef8"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfTxWthhld2" class="wh-inline-02de42c343bb" maxlength={25} /></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-078faed31491">
                    <tbody><tr>
                        <td class="wh-inline-fb577bdea42f"><PrintText {model} id="frm1600PT:Pg2Sc1SeqNo3" class="wh-inline-fd4b3b73717a" maxlength={20} /></td>
                        <td class="wh-inline-aa4cf70b8b5c"><PrintText {model} id="frm1600PT:Pg2Sc1TIN3" class="wh-inline-3e000522285a" maxlength={14} /></td>
                        <td class="wh-inline-c951f648577b"><PrintText {model} id="frm1600PT:Pg2Sc1Name3" class="wh-inline-596e862fad34" maxlength={40} /></td>
                        <td class="wh-inline-020f4e97bcda"><PrintText {model} id="frm1600PT:Pg2Sc1ATC3" class="wh-inline-6d37e5352466" maxlength={5} /></td>
                        <td class="wh-inline-9cf38611e7dd"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfIncPmt3" class="wh-inline-6e1aa182bce1" maxlength={25} /></td>
                        <td class="wh-inline-d854b698a2e2"><PrintText {model} id="frm1600PT:Pg2Sc1TaxRate3" class="wh-inline-6d37e5352466" maxlength={6} /></td>
                        <td class="wh-inline-c9afbbf77ef8"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfTxWthhld3" class="wh-inline-02de42c343bb" maxlength={25} /></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-078faed31491">
                    <tbody><tr>
                        <td class="wh-inline-fb577bdea42f"><PrintText {model} id="frm1600PT:Pg2Sc1SeqNo4" class="wh-inline-fd4b3b73717a" maxlength={20} /></td>
                        <td class="wh-inline-aa4cf70b8b5c"><PrintText {model} id="frm1600PT:Pg2Sc1TIN4" class="wh-inline-3e000522285a" maxlength={14} /></td>
                        <td class="wh-inline-c951f648577b"><PrintText {model} id="frm1600PT:Pg2Sc1Name4" class="wh-inline-596e862fad34" maxlength={40} /></td>
                        <td class="wh-inline-020f4e97bcda"><PrintText {model} id="frm1600PT:Pg2Sc1ATC4" class="wh-inline-6d37e5352466" maxlength={5} /></td>
                        <td class="wh-inline-9cf38611e7dd"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfIncPmt4" class="wh-inline-6e1aa182bce1" maxlength={25} /></td>
                        <td class="wh-inline-d854b698a2e2"><PrintText {model} id="frm1600PT:Pg2Sc1TaxRate4" class="wh-inline-6d37e5352466" maxlength={6} /></td>
                        <td class="wh-inline-c9afbbf77ef8"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfTxWthhld4" class="wh-inline-02de42c343bb" maxlength={25} /></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-078faed31491">
                    <tbody><tr>
                        <td class="wh-inline-fb577bdea42f"><PrintText {model} id="frm1600PT:Pg2Sc1SeqNo5" class="wh-inline-fd4b3b73717a" maxlength={20} /></td>
                        <td class="wh-inline-aa4cf70b8b5c"><PrintText {model} id="frm1600PT:Pg2Sc1TIN5" class="wh-inline-3e000522285a" maxlength={15} /></td>
                        <td class="wh-inline-c951f648577b"><PrintText {model} id="frm1600PT:Pg2Sc1Name5" class="wh-inline-596e862fad34" maxlength={40} /></td>
                        <td class="wh-inline-020f4e97bcda"><PrintText {model} id="frm1600PT:Pg2Sc1ATC5" class="wh-inline-6d37e5352466" maxlength={5} /></td>
                        <td class="wh-inline-9cf38611e7dd"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfIncPmt5" class="wh-inline-6e1aa182bce1" maxlength={25} /></td>
                        <td class="wh-inline-d854b698a2e2"><PrintText {model} id="frm1600PT:Pg2Sc1TaxRate5" class="wh-inline-6d37e5352466" maxlength={6} /></td>
                        <td class="wh-inline-c9afbbf77ef8"><PrintText {model} id="frm1600PT:Pg2Sc1AmtOfTxWthhld5" class="wh-inline-02de42c343bb" maxlength={25} /></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-85a533a5c7b6">
                    <tbody><tr>
                        <td class="wh-inline-5c648a859fec">
                          <span class="smallBold">Total Taxes Withheld and Remitted
                          </span>
                        </td>
                        <td class="wh-inline-c9afbbf77ef8"><PrintText {model} id="frm1600PT:Pg2Sc1TotTxWthhldAndRmtted" class="wh-inline-3e000522285a" maxlength={20} /></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-27372ac1cdef">
                    <tbody><tr>
                        <td class="wh-inline-61027cd49082"><span class="smallBold">Table 1 – Alphanumeric Tax Code (ATC)</span></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-c9283bc11c55 wh-atc-reference-table">
                    <tbody><tr>
                        <td class="wh-inline-59165a617646"><span class="smallBold">NATURE OF PAYMENT</span></td>
                        <td class="wh-inline-da525f58f306"><span class="smallBold">TAX RATE</span></td>
                        <td class="wh-inline-da525f58f306"><span class="smallBold">ATC</span></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-4a941700633f wh-atc-reference-table">
                    <tbody><tr>
                        <td class="wh-inline-66aa48377825">
                          <span class="wh-inline-a35fe996bbb7">
                            APPLICABLE TO GOVERNMENT WITHHOLDING AGENTS ONLY:</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-0ee3c4c4ed4a wh-atc-reference-table">
                    <tbody><tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Carriers and Keepers of Garages</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">3%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 030</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Franchise Tax on Gas and Utilities</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">2%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 040</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Franchise Tax on radio &amp; radio &amp; TV
                            broadcasting companies whose annual gross receipts
                            do not exceed P10M &amp;    who are not
                            VAT-registered taxpayers</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">3%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 050</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Life Insurance Premiums</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">2%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 070</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Overseas Dispatch, Message or Conversation
                            from the Philippines</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">10%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 090</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Business tax on Agents of Foreign Insurance
                            Companies – Insurance Agents</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">4%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 120</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Business tax on Agents of Foreign Insurance
                            Companies – Owner of the Property</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">5%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 121</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on International Carriers</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">3%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 130</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Cockpits</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">18%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 140</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on amusement places, such as cabarets, night and
                            day clubs, videoke bars, karaoke bars, karaoke
                            television,    karaoke boxes, music lounges and
                            other similar establishments</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">18%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 150</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Boxing exhibitions</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">10%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 160</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Professional basketball games</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">15%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 170</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on jai-alai and race tracks</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">30%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 180</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on sale, barter or exchange of stocks listed and
                            traded through Local Stock exchange</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">6/10 of 1%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 200</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on shares of stock sold or exchanged through
                            initial and secondary public offering:
                                         - Not over 25%              - Over 25%
                            but not exceeding 33 1/3%              - Over 33
                            1/3%</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">4%2%1%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 201WB 202WB 203</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Banks and Non-Bank Financial Intermediaries
                            Performing Quasi Banking Functions</span>
                        </td>
                        <td class="wh-inline-746476aeae5d">
                          <span class="wh-inline-66cabac297c8"></span>
                        </td>
                        <td class="wh-inline-746476aeae5d">
                          <span class="wh-inline-66cabac297c8"></span>
                        </td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            A.   On interest, commissions and discounts from
                            lending activities as well as income from financial
                            leasing, on              the basis of the remaining
                            maturities of instrument from which such receipts
                            are derived              -  Maturity period is five
                            years or less              -  Maturity period is
                            more than five years</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">5%1%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 301WB 303</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            B.   On dividends and equity shares and net income
                            of subsidiaries</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">0%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 102</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            C.   On royalties, rentals of property, real or
                            personal, profits from exchange and all other items
                            treated as gross              income under the Code</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">7%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 103</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            D.   On net trading gains within the taxable year on
                            foreign currency, debt securities, derivatives and
                            other              similar financial instruments</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">7%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 104</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Tax on Other Non-Banks Financial Intermediaries not
                            Performing Quasi-Banking Functions</span>
                        </td>
                        <td class="wh-inline-746476aeae5d">
                          <span class="wh-inline-66cabac297c8"></span>
                        </td>
                        <td class="wh-inline-746476aeae5d">
                          <span class="wh-inline-66cabac297c8"></span>
                        </td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            A.   On interest, commissions and discounts from
                            lending activities as well as Income from financial
                            leasing, on              the basis of the remaining
                            maturities of Instrument from which such receipts
                            are derived              -  Maturity period is five
                            years or less              -  Maturity period is
                            more than five years</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">5%1%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 108WB 109</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            B.   On all other items treated as gross income
                            under the code              the basis of the
                            remaining maturities of Instrument from which such
                            receipts are derived</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">5%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 110</span></td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-cb80e9e1079c wh-atc-reference-table">
                    <tbody><tr>
                        <td class="wh-inline-66aa48377825">
                          <span class="wh-inline-a35fe996bbb7">
                            APPLICABLE TO BOTH GOVERNMENT AND PRIVATE
                            WITHHOLDING AGENTS:</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table class="wh-inline-a0550a7992eb wh-atc-reference-table">
                    <tbody><tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Persons Exempt from VAT under Sec. 109BB
                            (creditable)-Government Withholding Agent</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">3%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 080</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Persons Exempt from VAT under Sec. 109BB
                            (creditable)-Private Withholding Agent</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">3%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 082</span></td>
                      </tr>
                      <tr>
                        <td class="wh-inline-d26ef6cd6b3a">
                          <span class="wh-inline-66cabac297c8">
                            Persons Exempt from VAT under Section 109BB (final)
                            (Section 116 applies)</span>
                        </td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">3%</span></td>
                        <td class="wh-inline-746476aeae5d"><span class="wh-inline-66cabac297c8">WB 084</span></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
      </div>
  </div>
  <ContinuationPages code="1600PTv2018" {model} />
</article>
