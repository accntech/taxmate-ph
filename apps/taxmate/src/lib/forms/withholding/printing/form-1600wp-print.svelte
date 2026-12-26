<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import {
    printBindingRows,
    withholdingPrintFields,
  } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, select, values, zeroAmounts } = withholdingPrintFields("frm1600WP:");
  export const printBindings: readonly PrintBinding[] = [
    ...blank(
      "DateWithholdingMonth", "DateWithholdingDay", "DateWithholdingYear",
      "DateWithholdingToMonth", "DateWithholdingToDay", "DateWithholdingToYear",
    ),
    ...choices("AmendedReturn1", {
      "AmendedReturn_1": "Y", "AmendedReturn_2": "N",
    }, "AmendedReturn_2"),
    ...values("0", "txtSheets"),
    ...choices("AnyTaxHeld", { "AnyTaxHeld_1": "Y", "AnyTaxHeld_2": "N" }),
    ...blank("txtTIN1", "txtTIN2", "txtTIN3", "txtBranchCode"),
    { id: "rdoSelect", key: "frm1600WP:txtRDOCode" },
    ...choices("CategoryAgent", { "CategoryAgent_P": "P", "CategoryAgent_G": "G" }),
    ...blank("txtTaxpayerName", "txtAddress", "txtZipCode"),
    ...choices("SpecialLaw", { "SpecialLaw_1": "Y", "SpecialLaw_2": "N" }, "SpecialLaw_2"),
    select("SpecialLawSelect", "", { "0": "", "1": "Special Rate", "2": "International Tax\nTreaty" }),
    ...zeroAmounts(
      "txtTax12", "txtTax13", "txtTax14", "txtTax15A", "txtTax15B", "txtTax15C", "txtTax15D",
      "txtTax16",
    ),
    ...printBindingRows(1, 10, row => [
      ...blank(
        `dtSched:txtTin${row}`, `dtSched:txtFullname${row}`, `dtSched:drpAtcCode${row}`,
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
    createWithholdingPrintModel("1600WP", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1600WP" aria-label="BIR Form 1600WP print preview">
  <div class="withholding-print-page-content wh-page-1600wp-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-5bbf640ad348" id="wrapper">
      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-3d107ba1562e">
        <tbody><tr><td>
              <div id="formPaper">
                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-aa50be150721">
                  <tbody>
                    <tr>
                      <td>
                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-e44e98fb6eb8">
                          <tbody><tr>
                              <td class="wh-inline-c94d939e61dc"><p>
                                  <img alt="birlogo" class="wh-inline-0c0d8c42d652" height="49" src="/forms/withholding/shared/birflog.gif" width="51"/>
                                </p></td>
                              <td class="wh-inline-0ce8da9bfb65">
                                <span class="wh-inline-429482632af7">Republika ng Pilipinas
                                  <br />Kagawaran ng Pananalapi
                                  <br />Kawanihan ng Rentas Internas</span>
                              </td>
                              <td class="wh-inline-e3d8c3c0e17b">
                                <span class="wh-inline-1b29e9eb50ae">Remittance Return of Percentage<br />Tax on
                                  Winnings and Prizes<br />Withheld by Race
                                  Track Operators</span>
                              </td>
                              <td class="wh-inline-17b28d4523d2">
                                <span class="wh-inline-429482632af7">BIR Form No.<br /></span>
                                <span class="wh-inline-c1d61ad77e0f">1600-WP<br /></span>
                                <span class="wh-inline-429482632af7">January 2010 (ENCS)</span>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTd wh-inline-d4928a7f8919">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1f558151beea">
                                  <tbody class="wh-inline-afe9c6ec456f">
                                    <tr>
                                      <td><span class="wh-inline-3d3a68672c3c">1</span></td>
                                      <td colspan="2"><span class="wh-inline-cb3a2164388b">Date of Withholding (MM/DD/YYYY)</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td class="wh-inline-6e7a6059caa6">
                                        From <PrintText {model} id="frm1600WP:DateWithholdingMonth" class="wh-source-size-1" maxlength={2} size={1} />
                                        <PrintText {model} id="frm1600WP:DateWithholdingDay" class="wh-source-size-1" maxlength={2} size={1} />
                                        <PrintText {model} id="frm1600WP:DateWithholdingYear" class="wh-source-size-2" maxlength={4} size={2} />
                                      </td>
                                      <td class="wh-inline-6e7a6059caa6">
                                        To  <PrintText {model} id="frm1600WP:DateWithholdingToMonth" class="wh-source-size-1" maxlength={2} size={1} />
                                        <PrintText {model} id="frm1600WP:DateWithholdingToDay" class="wh-source-size-1" maxlength={2} size={1} />
                                        <PrintText {model} id="frm1600WP:DateWithholdingToYear" class="wh-source-size-2" maxlength={4} size={2} />
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-2b9773fff6d4">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-12b3b55370ba">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">2</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">Amended Return?</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td>
                                        <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669" id="frm1600WP:j_id217">
                                          <div class="wh-inline-21bb1b004c5b">
                                            <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-2ddf33eef4c7">
                                              <tbody>
                                                <tr>
                                                  <td><PrintCheck {model} type="radio" id="frm1600WP:AmendedReturn_1" /><span class="wh-inline-29f23e97af51">Yes</span>
                                                  </td>
                                                  <td><PrintCheck {model} type="radio" id="frm1600WP:AmendedReturn_2" /><span class="wh-inline-29f23e97af51">No</span></td>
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
                              <td class="tblFormTd wh-inline-d7e46796d3a1">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f7e2aaae83a3">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">3</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached?</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td><PrintText {model} id="frm1600WP:txtSheets" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} /></td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-c7b7a70e84bf">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-bd4f7a148968">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">4</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">Any Taxes Withheld?</span></td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td>
                                        <fieldset class="iceSelOneRb fieldText1 wh-inline-3276beb56669" id="frm1600WP:j_id252">
                                          <div class="wh-inline-21bb1b004c5b">
                                            <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-aa490163b861">
                                              <tbody>
                                                <tr>
                                                  <td><PrintCheck {model} type="radio" id="frm1600WP:AnyTaxHeld_1" /><span class="wh-inline-29f23e97af51">Yes</span>
                                                  </td>
                                                  <td><PrintCheck {model} type="radio" id="frm1600WP:AnyTaxHeld_2" /><span class="wh-inline-29f23e97af51">No</span></td>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTdPart">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a0c744a6c827">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-2bf0f868d38c">
                                        <span class="wh-inline-3d3a68672c3c">Part I</span></td>
                                      <td class="wh-inline-79f7ff9a20ed">
                                        <div class="wh-inline-a30033456d9a">
                                          <span class="wh-inline-ea31ef5fe7a0">Background Information</span>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTd wh-inline-6c48a8c4c00c">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-caafc407c73c">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">5</span></td>
                                      <td>
                                        <span class="wh-inline-cb3a2164388b">TIN
                                        </span>
                                        <span class="wh-inline-649b1ec8a1ed">
                                          <PrintText {model} id="frm1600WP:txtTIN1" class="wh-source-size-2" maxlength={3} size={2} />
                                          <PrintText {model} id="frm1600WP:txtTIN2" class="wh-source-size-2" maxlength={3} size={2} />
                                          <PrintText {model} id="frm1600WP:txtTIN3" class="wh-source-size-2" maxlength={3} size={2} />
                                          <PrintText {model} id="frm1600WP:txtBranchCode" class="wh-source-size-2" maxlength={5} size={2} />
                                        </span>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-960fafcbc7b8">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-908f92456cca">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">6</span><span class="wh-inline-cb3a2164388b">RDO Code
                                        </span></td>
                                      <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-28106dbdf62d">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-fef9e50104ea">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-37ea6041f531"><span class="wh-inline-3d3a68672c3c">7</span><span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span></td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <div class="wh-inline-a30033456d9a">
                                          <fieldset class="iceSelOneRb fieldText1 wh-inline-3c077a66fcca" id="frm1600WP:j_id392">
                                            <div class="wh-inline-21bb1b004c5b">
                                              <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-b63aacdca7b1">
                                                <tbody>
                                                  <tr>
                                                    <td><PrintCheck {model} type="radio" id="frm1600WP:CategoryAgent_P" />
                                                      <span class="wh-inline-e8056ff2b0b8">Private</span>
                                                    </td>
                                                    <td><PrintCheck {model} type="radio" id="frm1600WP:CategoryAgent_G" />
                                                      <span class="wh-inline-e8056ff2b0b8">Government</span></td>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTd wh-inline-b5bfcb1cc47d">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2979dea04683">
                                  <tbody>
                                    <tr>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2979dea04683">
                                          <tbody>
                                            <tr>
                                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">8</span></td>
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
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2979dea04683">
                                          <tbody>
                                            <tr>
                                              <td class="wh-inline-6b6ee2d44756">
                                              </td>
                                              <td><PrintText {model} id="frm1600WP:txtTaxpayerName" class="wh-source-size-70" maxlength={50} size={70} /></td>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTd wh-inline-365c0e9ad52e">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-13c2a30034a7">
                                  <tbody>
                                    <tr>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-13c2a30034a7">
                                          <tbody>
                                            <tr>
                                              <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">9</span></td>
                                              <td><span class="wh-inline-cb3a2164388b">Registered Address</span></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-13c2a30034a7">
                                          <tbody>
                                            <tr>
                                              <td class="wh-inline-6b6ee2d44756">
                                              </td>
                                              <td><PrintText {model} id="frm1600WP:txtAddress" class="wh-source-size-130" maxlength={150} size={130} /></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>
                              </td>
                              <td class="tblFormTd wh-inline-4f51266b1d19">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9557bad074d8">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-7777c2f5e271"><span class="wh-inline-3d3a68672c3c">10</span><span class="wh-inline-cb3a2164388b">Zip Code</span></td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <div class="wh-inline-a30033456d9a">
                                          <PrintText {model} id="frm1600WP:txtZipCode" class="wh-source-size-12" maxlength={12} size={12} />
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTd wh-inline-adc2f0ddcdae">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2dd1fd822e01">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-6ebe5801530e"><span class="wh-inline-3d3a68672c3c">11</span><span class="wh-inline-cb3a2164388b">Are there payees availing of tax
                                          relief under Special Law or
                                          International Tax Treaty?</span></td>
                                    </tr>
                                    <tr>
                                      <td>
                                        <div class="wh-inline-21bb1b004c5b">
                                          <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-2979dea04683">
                                            <tbody>
                                              <tr>
                                                <td><PrintCheck {model} type="radio" id="frm1600WP:SpecialLaw_1" /><span class="wh-inline-29f23e97af51">Yes</span>
                                                </td>
                                                <td><PrintCheck {model} type="radio" id="frm1600WP:SpecialLaw_2" /><span class="wh-inline-29f23e97af51">No</span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </div>
                                        <div class="wh-inline-9126384fe65b">
                                          If yes, specify
                                          <span aria-label="SpecialLawSelect" class="labels wh-print-select wh-inline-9d10a8435a5a" data-field-id="frm1600WP:SpecialLawSelect" data-print-control="select" id="frm1600WP:SpecialLawSelect">{model.text["frm1600WP:SpecialLawSelect"] ?? ""}</span>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTdPart">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a0c744a6c827">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-36fe9f8cef2e">
                                        <span class="wh-inline-3d3a68672c3c">Part II</span></td>
                                      <td class="wh-inline-f8ee3560ed06">
                                        <div class="wh-inline-a30033456d9a">
                                          <span class="wh-inline-ea31ef5fe7a0">Computation of Tax</span>
                                        </div>
                                      </td>
                                      <td></td>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTd wh-inline-3709648fafb2">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-340bc6ad9f21" id="tblPartIIComputeTax">
                                  <thead>
                                    <tr>
                                      <td class="wh-inline-69652284d042"><span class="wh-inline-26daa3b07341">NATURE OF INCOME PAYMENT
                                        </span></td>
                                      <td class="wh-inline-e07e030c9d3c"><a id="btnAddATCPartII">ATC </a>
                                      </td>
                                      <td class="wh-inline-80c99a796975"><span class="wh-inline-26daa3b07341">TAX BASE</span></td>
                                      <td class="wh-inline-8f448794e90d"><span class="wh-inline-26daa3b07341">TAX RATE</span></td>
                                      <td class="wh-inline-80c99a796975"><span class="wh-inline-26daa3b07341">TAX REQUIRED TO <br />
                                          BE WITHHELD</span></td>
                                    </tr>
                                  </thead>
                                  <tbody id="tbodyComputeTax">{#each model.atcRows as row, index (row.id)}<tr><td class="wh-atc-description">{row.description}</td>{#each row.cells as cell, cellIndex (cell.id)}<td><input type="text" readonly aria-label={cell.id} class={["wh-inline-4be03d4e8cf1", "wh-inline-5f326564a568 wh-source-size-25", "wh-inline-437d83d00442", "wh-inline-5f326564a568 wh-source-size-25"][cellIndex]} size={[20, 25, 20, 25][cellIndex]} data-print-control="text" data-print-value data-field-id={cell.id} id={cell.id} value={cell.value} />{#if cellIndex === 2}%{/if}</td>{/each}</tr>{/each}</tbody>
                                </table>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td>
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody>
                            <tr>
                              <td class="tblFormTd">
                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-fd28291f0a1a">
                                  <tbody>
                                    <tr>
                                      <td class="wh-inline-3ef6362bb4b4"><span class="wh-inline-3d3a68672c3c">12</span></td>
                                      <td class="wh-inline-9d92617c41f2"><span class="wh-inline-cb3a2164388b">
                                        </span><span class="wh-inline-97f71f169000">Tax Required to be Withheld and
                                          Remitted</span></td>
                                      <td class="wh-inline-f969c88ca4eb">
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td class="wh-inline-4988e20c99f1"><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">12</span>
                                          <PrintText {model} id="frm1600WP:txtTax12" class="wh-inline-812e4c336b04 wh-source-size-20" maxlength={25} size={20} />
                                        </span></td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-3d3a68672c3c">13</span></td>
                                      <td><span class="wh-inline-97f71f169000">
                                          Less: Tax Remitted in Return
                                          Previously Filed, if this is an
                                          amended return</span></td>
                                      <td>
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">13</span>
                                          <PrintText {model} id="frm1600WP:txtTax13" class="wh-inline-80ec55322565 wh-source-size-20" maxlength={25} size={20} />
                                        </span></td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-3d3a68672c3c">14</span></td>
                                      <td><span class="wh-inline-cb3a2164388b">
                                          T</span><span class="wh-inline-97f71f169000">ax Still Due / (Overremittance)</span></td>
                                      <td>
                                        <div class="spacePadder"></div>
                                      </td>
                                      <td><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">14</span>
                                          <PrintText {model} id="frm1600WP:txtTax14" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} />
                                        </span></td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-3d3a68672c3c">15</span></td>
                                      <td colspan="2"><span class="wh-inline-cb3a2164388b">
                                          Add: Penalties</span></td>
                                      <td> </td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td colspan="2">
                                        <table class="wh-inline-adc822afedc4">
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
                                        <table class="wh-inline-aef865ccebac">
                                          <tbody>
                                            <tr>
                                              <td class="wh-inline-7e87013db7e8">
                                                <span class="wh-inline-649b1ec8a1ed"><b>15A</b>
                                                  <PrintText {model} id="frm1600WP:txtTax15A" class="wh-inline-80ec55322565 wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                              </td>
                                              <td class="wh-inline-bae72bc39f43">
                                                <span class="wh-inline-649b1ec8a1ed"><b>15B</b>
                                                  <PrintText {model} id="frm1600WP:txtTax15B" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                              </td>
                                              <td class="wh-inline-bae72bc39f43">
                                                <span class="wh-inline-649b1ec8a1ed"><b>15C</b>
                                                  <PrintText {model} id="frm1600WP:txtTax15C" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={25} size={20} />
                                                </span>
                                              </td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </td>
                                      <td>
                                        <div class="spacePadder">
                                          <span class="wh-inline-3d3a68672c3c">15D</span>
                                          <PrintText {model} id="frm1600WP:txtTax15D" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} />
                                        </div>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td><span class="wh-inline-3d3a68672c3c">16</span></td>
                                      <td colspan="2"><span class="wh-inline-97f71f169000">Total Amount Still
                                          Due/(Overremittance) (Sum of items
                                          14&amp; 15D)</span></td>
                                      <td>
                                        <div class="spacePadder">
                                          <span class="wh-inline-3d3a68672c3c">16</span>
                                          <PrintText {model} id="frm1600WP:txtTax16" class="iceInpTxt-dis wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} />
                                        </div>
                                      </td>
                                    </tr>
                                    <tr>
                                      <td> </td>
                                      <td colspan="2"><span class="wh-inline-97f71f169000">For late filers with overremittance,
                                          extend amount of Penalties (Item 15D
                                          to 16)</span></td>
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
                        <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-f67ab6bb1f60">
                          <tbody><tr>
                              <td class="tblFormTd wh-inline-3709648fafb2">
                                <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-fd28291f0a1a" id="tblScheduleII">
                                  <tbody><tr>
                                      <td colspan="2"> Schedule 1.1 </td>
                                      <td class="wh-inline-a30033456d9a" colspan="6">
                                        ALPHABETICAL LIST OF PAYEES FROM WHOM
                                        TAXES WERE WITHHELD <br />
                                        (Attach additional sheet/s if necessary)
                                      </td>
                                    </tr>
                                    <tr>
                                      <td class="wh-inline-c8344f7aea68" colspan="3"><span class="wh-inline-97f71f169000">PAYEE DETAILS</span></td>
                                      <td class="wh-inline-62c7b1cc0b82"> </td>
                                      <td class="wh-inline-c8344f7aea68" colspan="4"><span class="wh-inline-97f71f169000">INCOME PAYMENT/TAX WITHHELD DETAILS</span></td>
                                    </tr>
                                    <tr>
                                      <td class="wh-inline-a83cd8bc6e20"><span class="wh-inline-97f71f169000">(1) <br />
                                          SEQ <br />
                                          NO.
                                        </span>
                                      </td>
                                      <td class="wh-inline-a83cd8bc6e20"><span class="wh-inline-97f71f169000">(2) TIN</span></td>
                                      <td class="wh-inline-3709648fafb2"><span class="wh-inline-97f71f169000">(3) INDIVIDUAL/ CORPORATION (LAST
                                          NAME, FIRST NAME, MIDDLE NAME FOR
                                          INDIVIDUALS OR REGISTERED NAME FOR
                                          NON-INDIVIDUALS)</span>
                                      </td>
                                      <td> </td>
                                      <td class="wh-inline-a83cd8bc6e20"><span class="wh-inline-97f71f169000">(4) ATC</span></td>
                                      <td class="wh-inline-a83cd8bc6e20"><span class="wh-inline-97f71f169000">(5) NATURE OF PAYMENT</span></td>
                                      <td class="wh-inline-a83cd8bc6e20"><span class="wh-inline-97f71f169000">(6) AMOUNT</span>
                                      </td>
                                      <td class="wh-inline-a83cd8bc6e20"><span class="wh-inline-97f71f169000">(7) TAX RATE(%)
                                        </span></td>
                                      <td class="wh-inline-a83cd8bc6e20">
                                        <span class="wh-inline-97f71f169000">(8) TAX REQUIRED TO BE WITHHELD
                                        </span>
                                      </td>
                                      <td></td>
                                    </tr>
                                    <tr>
                                      <td class="wh-inline-df13d838da54">1</td>
                                      <td class="wh-inline-73f83b4aa463"><PrintText {model} id="frm1600WP:dtSched:txtTin1" maxlength={14} /></td>
                                      <td class="wh-inline-73f83b4aa463"><PrintText {model} id="frm1600WP:dtSched:txtFullname1" maxlength={50} /></td>
                                      <td class="wh-inline-8f788499dc44">
                                        <a id="frm1600WP:dtSched:btnATCcode1">ATC
                                        </a>
                                      </td>
                                      <td class="wh-inline-ae5bb6dc1201"><PrintText {model} id="frm1600WP:dtSched:drpAtcCode1" class="wh-inline-810a2209b92c" /></td>
                                      <td class="wh-inline-111db8d93b5f"><PrintText {model} id="frm1600WP:dtSched:naturePayment1" /></td>
                                      <td class="wh-inline-be7269108542"><PrintText {model} id="frm1600WP:dtSched:amount1" class="wh-inline-386bb5d6139a" maxlength={17} /></td>
                                      <td class="wh-inline-4bb8433cc747"><PrintText {model} id="frm1600WP:dtSched:txtRatePercent1" class="wh-inline-3f694d7c9783" /></td>
                                      <td class="wh-inline-be7269108542">
                                        <PrintText {model} id="frm1600WP:dtSched:taxWithheld1" class="wh-inline-55bf030b8201 wh-source-size-20" maxlength={25} size={20} />
                                      </td>
                                      <td class="wh-inline-fb80c902a415"> </td>
                                    </tr>
                                    <tr>
                                      <td>2</td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:txtTin2" maxlength={14} /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:txtFullname2" maxlength={50} /></td>
                                      <td>
                                        <a id="frm1600WP:dtSched:btnATCcode2">ATC
                                        </a>
                                      </td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:drpAtcCode2" class="wh-inline-810a2209b92c" /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:naturePayment2" /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:amount2" class="wh-inline-386bb5d6139a" maxlength={17} /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:txtRatePercent2" class="wh-inline-e8a15c9bf15f" /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:taxWithheld2" class="wh-inline-55bf030b8201 wh-source-size-20" maxlength={25} size={20} /></td>
                                      <td class="wh-inline-fb80c902a415"> </td>
                                    </tr>
                                    <tr>
                                      <td>3</td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:txtTin3" maxlength={14} /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:txtFullname3" maxlength={50} /></td>
                                      <td>
                                        <a id="frm1600WP:dtSched:btnATCcode3">ATC
                                        </a>
                                      </td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:drpAtcCode3" class="wh-inline-810a2209b92c" /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:naturePayment3" /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:amount3" class="wh-inline-386bb5d6139a" maxlength={17} /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:txtRatePercent3" class="wh-inline-e8a15c9bf15f" /></td>
                                      <td><PrintText {model} id="frm1600WP:dtSched:taxWithheld3" class="wh-inline-812e4c336b04 wh-source-size-20" maxlength={25} size={20} /></td>
                                      <td class="wh-inline-fb80c902a415"> </td>
                                    </tr>
                                    {#each [4, 5, 6, 7, 8, 9, 10] as row (row)}
                                      <tr>
                                        <td>{row}</td>
                                        <td><PrintText {model} id="frm1600WP:dtSched:txtTin{row}" maxlength={14} /></td>
                                        <td><PrintText {model} id="frm1600WP:dtSched:txtFullname{row}" maxlength={50} /></td>
                                        <td>
                                          <!-- svelte-ignore a11y_missing_attribute (inert print anchor for the ATC label) --><a id="frm1600WP:dtSched:btnATCcode{row}">ATC
                                          </a>
                                        </td>
                                        <td><PrintText {model} id="frm1600WP:dtSched:drpAtcCode{row}" class="wh-inline-810a2209b92c" /></td>
                                        <td><PrintText {model} id="frm1600WP:dtSched:naturePayment{row}" /></td>
                                        <td><PrintText {model} id="frm1600WP:dtSched:amount{row}" class="wh-inline-386bb5d6139a" maxlength={17} /></td>
                                        <td><PrintText {model} id="frm1600WP:dtSched:txtRatePercent{row}" class="wh-inline-e8a15c9bf15f" /></td>
                                        <td><PrintText {model} id="frm1600WP:dtSched:taxWithheld{row}" class="wh-inline-55bf030b8201 wh-source-size-20" maxlength={25} size={20} /></td>
                                        <td class="wh-inline-fb80c902a415"> </td>
                                      </tr>
                                    {/each}
                                    <tr>
                                      <td colspan="2">Total</td>
                                      <td colspan="6"></td>
                                      <td colspan="2"><PrintText {model} id="frm1600WP:dtSched:TotaltaxWithheld" class="wh-inline-55bf030b8201 wh-source-size-20" maxlength={25} size={20} /></td>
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
                        <div class="imgClass wh-inline-55bf5a126da7">
                          <table class="wh-inline-f229be09c47e">
                            <tbody><tr>
                                <td colspan="7">I declare, under the penalties of perjury
                                  that this return has been made in good faith,
                                  verified by me, and to the best of my
                                  knowledge and belief,
                                  <br />is true and correct, pursuant to the
                                  provisions of the National Internal Revenue
                                  Code, as amended, and the regulations issued
                                  under authority thereof.
                                  <br />
                                </td>
                              </tr>
                              <tr>
                                <td colspan="3"><b>17</b>________________________________________________
                                  <br />Taxpayer/Authorized
                                  Representative/Accredited Tax Agent
                                  <br />
                                </td>
                                <td colspan="2">________________________
                                  <br />Title/Position of Signatory
                                  <br />
                                </td>
                                <td colspan="2">________________________
                                  <br />TIN of Signatory
                                  <br />
                                </td>
                              </tr>
                              <tr>
                                <td colspan="3">________________________________________________
                                  <br />Tax Agent Acc. No./Atty's Roll No. (if
                                  applicable)
                                  <br />
                                </td>
                                <td colspan="2">________________________
                                  <br />Date of Issuance
                                  <br />
                                </td>
                                <td colspan="2">________________________
                                  <br />Date of Expiry
                                  <br />
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        <div class="imgClass wh-inline-55bf5a126da7">
                          <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" id="frm1600WP:jurat" src="/forms/withholding/1600-wp/1600WP_new.jpg" width="990"/>
                        </div>
                        <div class="imgClass wh-inline-4b279d6b28a6">
                          <table class="wh-inline-b5912745581b">
                            <tbody><tr>
                                <td>Machine Validation/Revenue Official Receipt
                                  Details (If not filed with the bank)<br /><br/><br /><br /><br /></td>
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
            <td class="wh-inline-3709648fafb2"><img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" id="frm1600WP:bcsImg" src="/forms/withholding/shared/BCS.jpg"/></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <ContinuationPages code="1600WP" {model} />
</article>
