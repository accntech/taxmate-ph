<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import {
    labeledPrintMonths,
    taxReliefPrintOptions,
    withholdingPrintFields,
  } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, select, values, zeroAmounts } = withholdingPrintFields("frm1602:");
  export const printBindings: readonly PrintBinding[] = [
    select("MonthEnd", "", labeledPrintMonths),
    ...blank("txtYear"),
    ...choices("AmendedRtn", { "AmendedRtn1": "Y", "AmendedRtn2": "N" }, "AmendedRtn2"),
    ...values("0", "txtSheets"),
    ...choices("OptTaxWithheld", { "OptTaxWithheld1": "Y", "OptTaxWithheld2": "N" }),
    ...blank("txtTIN1", "txtTIN2", "txtTIN3", "txtBranchCode"),
    { id: "rdoSelect", key: "frm1602:txtRDOCode" },
    ...blank("txtLineBus", "txtTaxpayerName", "txtTelNum", "txtAddress", "txtZipCode"),
    ...choices("OptCategoryAgent", { "OptCategoryAgent1": "P", "OptCategoryAgent2": "G" }),
    ...choices("OptSpecialTax", {
      "OptSpecialTax1": "Y", "OptSpecialTax2": "N",
    }, "OptSpecialTax2"),
    select("lstSpecialTax", "", taxReliefPrintOptions),
    ...values("WI161", "txtATC14"),
    ...zeroAmounts("txt14A"),
    ...values("20.00%", "txt14B"),
    ...zeroAmounts("txt14C"),
    ...values("WC161", "txtATC15"),
    ...zeroAmounts("txt15A"),
    ...values("20.00%", "txt15B"),
    ...zeroAmounts("txt15C"),
    ...values("WI161", "txtATC16"),
    ...zeroAmounts("txt16A"),
    ...values("20.00%", "txt16B"),
    ...zeroAmounts("txt16C"),
    ...values("WC161", "txtATC17"),
    ...zeroAmounts("txt17A"),
    ...values("20.00%", "txt17B"),
    ...zeroAmounts("txt17C"),
    ...values("WI163", "txtATC18"),
    ...zeroAmounts("txt18A"),
    ...values("20.00%", "txt18B"),
    ...zeroAmounts("txt18C"),
    ...values("WC163", "txtATC19"),
    ...zeroAmounts("txt19A"),
    ...values("20.00%", "txt19B"),
    ...zeroAmounts("txt19C"),
    ...values("WI162", "txtATC20"),
    ...zeroAmounts("txt20A"),
    ...values("20.00%", "txt20B"),
    ...zeroAmounts("txt20C"),
    ...values("WC162", "txtATC21"),
    ...zeroAmounts("txt21A"),
    ...values("20.00%", "txt21B"),
    ...zeroAmounts("txt21C"),
    ...values("WI440", "txtATC22"),
    ...zeroAmounts("txt22A"),
    ...values("20.00%", "txt22B"),
    ...zeroAmounts("txt22C"),
    ...values("WI441", "txtATC22B"),
    ...zeroAmounts("txt22D"),
    ...values("12.00%", "txt22E"),
    ...zeroAmounts("txt22F"),
    ...values("WI442", "txtATC22C"),
    ...zeroAmounts("txt22G"),
    ...values("5.00%", "txt22H"),
    ...zeroAmounts("txt22I"),
    ...values("WC440", "txtATC23"),
    ...zeroAmounts("txt23A"),
    ...values("20.00%", "txt23B"),
    ...zeroAmounts("txt23C"),
    ...values("WI170", "txtATC24"),
    ...zeroAmounts("txt24A"),
    ...values("15.00%", "txt24B"),
    ...zeroAmounts("txt24C", "txt24D"),
    ...values("WC170", "txtATC25"),
    ...zeroAmounts("txt25A"),
    ...values("15.00%", "txt25B"),
    ...zeroAmounts("txt25C", "txt25D", "txt26"),
    ...blank(
      "txt27", "txt27A", "txt27B", "txt27C", "txt27D", "txt28", "txt28A", "txt28B", "txt28C",
      "txt28D",
    ),
    ...zeroAmounts("txt29"),
    ...blank(
      "txt30", "txt30A", "txt30B", "txt30C", "txt30D", "txt31", "txt31A", "txt31B", "txt31C",
      "txt31D",
    ),
    ...zeroAmounts(
      "txt32", "txt33", "txt34", "txt35", "txt36A", "txt36B", "txt36C", "txt36D", "txt37",
      "txtReg1", "txtForeign1", "txtTotal1C", "txtInst1", "txtReg2", "txtForeign2",
      "txtTotal2C", "txtInst2", "txtReg3", "txtForeign3", "txtTotal3C", "txtInst3", "txtReg4",
      "txtForeign4", "txtTotal4C", "txtInst4", "txtReg5", "txtForeign5", "txtTotal5C",
      "txtInst5", "txtReg6", "txtForeign6", "txtTotal6C", "txtInst6", "txtReg7", "txtForeign7",
      "txtTotal7C", "txtInst7", "txtReg8", "txtForeign8", "txtTotal8C", "txtInst8", "txtReg9",
      "txtForeign9", "txtTotal9C", "txtInst9", "txtReg10", "txtForeign10", "txtTotal10C",
      "txtInst10", "txtTotalA", "txtTotalB", "txtTotalC", "txtTotalD",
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
    createWithholdingPrintModel("1602", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1602" aria-label="BIR Form 1602 print preview">
  <div class="withholding-print-page-content wh-page-1602-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-261d4bddbba0" id="wrapper">
      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-cce80e921797">
        <tbody><tr><td>
              <div id="formPaper">
                <div id="mainContent">
                  <br />
                  <div class="wh-inline-5e54d36688f3">
                    <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" height="86" id="frm1602:header" src="/forms/withholding/1602/1602_header.jpg" width="780"/>
                  </div>
                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-02ce50fc59ff">
                    <tbody><tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0792a8a3b1f3">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-7b33a69f16d7">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-fb3b554d5acf">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">1</span></td>
                                        <td colspan="2"><span class="wh-inline-cb3a2164388b">For the Month (MM/YYYY)</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <span aria-label="MonthEnd" class="labels wh-print-select" data-field-id="frm1602:MonthEnd" data-print-control="select" id="frm1602:MonthEnd">{model.text["frm1602:MonthEnd"] ?? ""}</span>
                                          <PrintText {model} id="frm1602:txtYear" class="wh-source-size-4" maxlength={4} size={4} />
                                        </td>
                                        <td> </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-a31e268fc0ed">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-e3240b0d8fd4">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">2</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Amended Return?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <div class="wh-inline-5c8a2699196f">
                                            <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b3797a316b64">
                                              <tbody>
                                                <tr>
                                                  <td><PrintCheck {model} type="radio" id="frm1602:AmendedRtn1" /><span class="wh-inline-534e2278e92c">Yes</span>
                                                  </td>
                                                  <td><PrintCheck {model} type="radio" id="frm1602:AmendedRtn2" /><span class="wh-inline-534e2278e92c">No</span></td>
                                                </tr>
                                              </tbody>
                                            </table>
                                          </div>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-37a54156c6bf">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-10924938c746">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">3</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td><PrintText {model} id="frm1602:txtSheets" class="wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-c7b7a70e84bf">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-c578f1aa2c22">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-4cf6c17959a7">4</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Any Taxes Withheld?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <div class="wh-inline-5c8a2699196f">
                                            <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-029318d8c751">
                                              <tbody>
                                                <tr>
                                                  <td><PrintCheck {model} type="radio" id="frm1602:OptTaxWithheld1" /><span class="wh-inline-534e2278e92c">Yes</span>
                                                  </td>
                                                  <td><PrintCheck {model} type="radio" id="frm1602:OptTaxWithheld2" /><span class="wh-inline-534e2278e92c">No</span></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0792a8a3b1f3">
                            <tbody><tr>
                                <td class="tblFormTdPart">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-aae34c231968">
                                    <tbody><tr>
                                        <td class="wh-inline-3d4505193e62">
                                          <span class="wh-inline-dd2eceacf41a">Part I</span></td>
                                        <td class="wh-inline-6d422eb26fd9">
                                          <div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-7dbd70daabfc">Background Information</span>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-d8a445e53bcd">
                            <tbody><tr><td class="tblFormTd wh-inline-19411c35714f">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f548f1499298">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">5</span></td>
                                        <td>
                                          <span class="wh-inline-cb3a2164388b">TIN
                                          </span>
                                          <span class="wh-inline-649b1ec8a1ed">
                                            <PrintText {model} id="frm1602:txtTIN1" class="wh-source-size-2" maxlength={3} size={2} />
                                            <PrintText {model} id="frm1602:txtTIN2" class="wh-source-size-2" maxlength={3} size={2} />
                                            <PrintText {model} id="frm1602:txtTIN3" class="wh-source-size-2" maxlength={3} size={2} />
                                            <PrintText {model} id="frm1602:txtBranchCode" class="wh-source-size-2" maxlength={5} size={2} />
                                          </span>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-2361a4600399">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-bdb59a3007a8">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">6</span><span class="wh-inline-cb3a2164388b">RDO Code
                                          </span></td>
                                        <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-ee18e890dfc1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6faf4bc5e775">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-15663751d502">7</span></td>
                                        <td>
                                          <span class="wh-inline-cb3a2164388b">Line of Business/Occupation
                                          </span>
                                          <span class="wh-inline-649b1ec8a1ed">
                                            <PrintText {model} id="frm1602:txtLineBus" class="wh-source-size-31" maxlength={60} size={31} />
                                          </span>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr></tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0792a8a3b1f3">
                            <tbody><tr><td class="tblFormTd wh-inline-b5bfcb1cc47d">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6cc0b14501bd">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6cc0b14501bd">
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
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-6cc0b14501bd">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1602:txtTaxpayerName" class="wh-source-size-70" maxlength={70} size={70} /></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-b41f9158b2dd">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a402e871c23b">
                                    <tbody><tr>
                                        <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">9</span><span class="wh-inline-cb3a2164388b">Telephone Number</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txtTelNum" class="wh-source-size-15" maxlength={20} size={15} />
                                          </div>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr></tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0792a8a3b1f3">
                            <tbody><tr><td class="tblFormTd wh-inline-c664df06286c">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9ae2a774779b">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9ae2a774779b">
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
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9ae2a774779b">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1602:txtAddress" class="wh-source-size-110" maxlength={150} size={110} /></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-96e21ef12eea">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a481b3c71127">
                                    <tbody><tr>
                                        <td class="wh-inline-7777c2f5e271"><span class="wh-inline-4cf6c17959a7">11</span><span class="wh-inline-cb3a2164388b">Zip Code</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txtZipCode" class="wh-source-size-2" maxlength={12} size={2} />
                                          </div>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr></tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-a62636a4c9d5">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-d252709062fc">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-5258d1db24e3">
                                    <tbody><tr>
                                        <td class="wh-inline-457aefb99927"><span class="wh-inline-4cf6c17959a7">12</span><span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <fieldset class="wh-inline-57aef9050ffa" id="frm1602:j_id392">
                                              <div class="wh-inline-5c8a2699196f">
                                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b63aacdca7b1">
                                                  <tbody>
                                                    <tr>
                                                      <td><PrintCheck {model} type="radio" id="frm1602:OptCategoryAgent1" /><span class="wh-inline-534e2278e92c">Private</span>
                                                      </td>
                                                      <td><PrintCheck {model} type="radio" id="frm1602:OptCategoryAgent2" /><span class="wh-inline-534e2278e92c">Government</span></td>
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
                                <td class="tblFormTd wh-inline-b425dbcde2f7">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-96e02113eae9">
                                    <tbody><tr>
                                        <td class="wh-inline-cd46dc456c46"><span class="wh-inline-4cf6c17959a7">13</span><span class="wh-inline-cb3a2164388b">Are there payees availing of tax
                                            relief under Special Law or
                                            International Tax Treaty?</span></td>
                                      </tr>
                                      <tr>
                                        <td class="wh-inline-cd46dc456c46">
                                          <div class="wh-inline-9cb088a595d0">
                                            <fieldset class="wh-inline-515aa0d5dec5" id="frm1602:j_id398">
                                              <div class="wh-inline-f77e37038764">
                                                <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-25e9882ec0fe">
                                                  <tbody>
                                                    <tr>
                                                      <td><PrintCheck {model} type="radio" id="frm1602:OptSpecialTax1" /><span class="wh-inline-534e2278e92c">Yes</span>
                                                      </td>
                                                      <td><PrintCheck {model} type="radio" id="frm1602:OptSpecialTax2" /><span class="wh-inline-534e2278e92c">No</span></td>
                                                      <td>
                                                        <span id="frm1602:j_id401">
                                                          If yes, specify</span>
                                                        <span aria-label="lstSpecialTax" class="labels wh-print-select wh-inline-9d10a8435a5a" data-field-id="frm1602:lstSpecialTax" data-print-control="select" id="frm1602:lstSpecialTax">{model.text["frm1602:lstSpecialTax"] ?? ""}</span>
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
                      </tr>
                      <tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-0792a8a3b1f3">
                            <tbody><tr>
                                <td class="tblFormTdPart">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-67af951bd1df">
                                    <tbody><tr>
                                        <td class="wh-inline-f5675d6f19b7">
                                          <span class="wh-inline-dd2eceacf41a">Part II</span></td>
                                        <td class="wh-inline-7c966751d8c4">
                                          <div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-7dbd70daabfc">Computation of Tax</span>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-c8576a0abf73">
                            <tbody><tr>
                                <td class="tblFormTd">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-76e792f83735">
                                    <tbody><tr>
                                        <td class="wh-inline-3ef6362bb4b4"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-cb3a2164388b">A.</span></b></span></td>
                                        <td class="wh-inline-90dea7b38b6a"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-cb3a2164388b">Details of Interest Payments
                                                and Tax Withheld Based on
                                                Regular Rates</span></b></span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-76e792f83735">
                                    <tbody><tr>
                                        <td class="wh-inline-4bb8433cc747">
                                        </td>
                                        <td class="wh-inline-52a96afa91b3"><span class="wh-inline-97f71f169000">Particulars</span></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><span class="wh-inline-97f71f169000">ATC</span></td>
                                        <td class="wh-inline-4bb8433cc747">
                                        </td>
                                        <td class="wh-inline-31351037be2f"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Total Interest/Yield Paid/Accrued</span>
                                          </div></td>
                                        <td class="wh-inline-4bb8433cc747">
                                        </td>
                                        <td class="wh-inline-d45d04df69ba"><span class="wh-inline-97f71f169000">Tax Rate</span></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><span class="wh-inline-97f71f169000">BSP Exchange Rate <br />
                                            on the date of remittance</span></td>
                                        <td class="wh-inline-5623894625dd"><span class="wh-inline-97f71f169000">
                                            Tax Required to be Withheld</span></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">14</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Individual</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC14" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">14A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                          <div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt14A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td><td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">14B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt14B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><span class="wh-inline-6d319e71fe1f"><b>14C</b></span></span>
                                          <PrintText {model} id="frm1602:txt14C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">15</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Corporation</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC15" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">15A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt15A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">15B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt15B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><span class="wh-inline-6d319e71fe1f"><b>15C</b></span></span>
                                          <PrintText {model} id="frm1602:txt15C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td colspan="11"><span class="wh-inline-97f71f169000"><b> Time Deposit</b></span></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">16</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Individual</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC16" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">16A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt16A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">16B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt16B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-232ced7b40ab"><b>16C</b></span>
                                          <PrintText {model} id="frm1602:txt16C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">17</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Corporation</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC17" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">17A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt17A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">17B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt17B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-232ced7b40ab"><b>17C</b></span>
                                          <PrintText {model} id="frm1602:txt17C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td colspan="11"><div class="wh-inline-a30033456d9a"></div>
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000"><b>Deposit Substitute/Others</b></span>
                                          </div></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">18</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Individual</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC18" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-232ced7b40ab"><b>18A</b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt18A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-232ced7b40ab"><b>18B</b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt18B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><span class="wh-inline-6d319e71fe1f"><b>18C</b></span></span>
                                          <PrintText {model} id="frm1602:txt18C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">19</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Corporation</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC19" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">19A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt19A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">19B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt19B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">19C</span></b></span>
                                          <PrintText {model} id="frm1602:txt19C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td colspan="11"><div class="wh-inline-a30033456d9a"></div>
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000"><b>Government Securities</b></span>
                                          </div></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">20</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Individual</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC20" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">20A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt20A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">20B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt20B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">20C</span></b></span>
                                          <PrintText {model} id="frm1602:txt20C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">21</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Corporation</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC21" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">21A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt21A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">21B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt21B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><span class="wh-inline-6d319e71fe1f"><b>21C</b></span></span>
                                          <PrintText {model} id="frm1602:txt21C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td colspan="11"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000"><b>Preterminated Long-term
                                                Deposits/Investments</b></span>
                                          </div></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Individual</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC22" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><span class="wh-inline-6d319e71fe1f"><b>22A</b></span></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt22A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt22B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22C</span></b></span>
                                          <PrintText {model} id="frm1602:txt22C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a"></div></td>
                                        <td class="wh-inline-bd4c5b120d8c"></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC22B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22D</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt22D" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22E</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt22E" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22F</span></b></span>
                                          <PrintText {model} id="frm1602:txt22F" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a"></div></td>
                                        <td class="wh-inline-bd4c5b120d8c"></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC22C" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22G</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt22G" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22H</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt22H" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">22I
                                              </span></b></span>
                                          <PrintText {model} id="frm1602:txt22I" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">23</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Corporation</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC23" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">23A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt23A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">23B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt23B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2">
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">23C</span></b></span>
                                          <PrintText {model} id="frm1602:txt23C" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td colspan="11"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000"><b>Foreign Currency Deposit</b></span>
                                          </div></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">24</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Individual</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC24" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">24A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt24A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">24B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt24B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">24C
                                                  <PrintText {model} id="frm1602:txt24C" class="wh-inline-8d34e592c9dd wh-source-size-10" maxlength={25} size={10} />
                                                </span></b></span>
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">24D</span></b></span>
                                          <PrintText {model} id="frm1602:txt24D" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">25</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">Corporation</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><PrintText {model} id="frm1602:txtATC25" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">25A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt25A" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">25B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt25B" class="wh-inline-899167ead8a0 wh-source-size-7" maxlength={5} size={7} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">25C</span><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">
                                                      <PrintText {model} id="frm1602:txt25C" class="wh-inline-8d34e592c9dd wh-source-size-10" maxlength={25} size={10} />
                                                    </span></b></span><span class="wh-inline-6d319e71fe1f">
                                                </span></b></span>
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">25D</span></b></span>
                                          <PrintText {model} id="frm1602:txt25D" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">26</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="9">
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000">
                                              Total Tax Required to be Withheld
                                              Based on Regular Rates (Sum of
                                              Items 14C to 22C, F, I, 23C, 24D,
                                              25D)</span>
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">26</span></b></span>
                                          <PrintText {model} id="frm1602:txt26" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} /></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-cb3a2164388b">B.</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="10">
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000"><b>Details of Interest Payment and
                                                Tax Withheld Based on Tax Treaty
                                                Rates</b></span>
                                          </div></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a"></div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Treaty Code</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><span class="wh-inline-97f71f169000">ATC</span></td>
                                        <td> </td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Total Interest</span>
                                          </div></td>
                                        <td> </td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Tax Rate</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Tax Required to be Withheld</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                        </td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-232ced7b40ab"><b>27</b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt27" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={2} size={5} />
                                          </div></td>
                                        <td class="wh-inline-dbffcadc9c4a"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">27A</span></b></span></td>
                                        <td class="wh-inline-6eaafb4418a0"><PrintText {model} id="frm1602:txt27A" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={5} size={5} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">27B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt27B" class="wh-inline-a2ee037606c1 wh-source-size-15" maxlength={15} size={15} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">27C</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt27C" class="wh-inline-a2ee037606c1 wh-source-size-3" maxlength={3} size={3} />
                                            <span class="wh-inline-cb3a2164388b">%</span>
                                          </div></td>
                                        <td class="wh-inline-6eaafb4418a0"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">27D</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-0fb026fca545"><PrintText {model} id="frm1602:txt27D" class="wh-inline-a2ee037606c1 wh-source-size-10" maxlength={12} size={10} /></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                        </td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">28</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt28" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={2} size={5} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">28A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><PrintText {model} id="frm1602:txt28A" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={5} size={5} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">28B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt28B" class="wh-inline-a2ee037606c1 wh-source-size-15" maxlength={15} size={15} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">28C</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt28C" class="wh-inline-a2ee037606c1 wh-source-size-3" maxlength={3} size={3} />
                                            <span class="wh-inline-cb3a2164388b">%</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">28D</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><PrintText {model} id="frm1602:txt28D" class="wh-inline-a2ee037606c1 wh-source-size-10" maxlength={12} size={10} /></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                        </td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-6d319e71fe1f"><b><span class="wh-inline-511fb66ceecf">29</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="9"><div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-6d319e71fe1f"><b><span class="wh-inline-6d319e71fe1f"><span class="wh-inline-97f71f169000">Total Tax Required to be
                                                    Withheld Based on Tax Treaty
                                                    Rates (Sum of Items 27D to
                                                    28D)</span></span>
                                              </b></span> <a id="btnSectionB">Section B </a>
                                          </div>
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">29</span></b></span>
                                          <PrintText {model} id="frm1602:txt29" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} />
                                          <span class="wh-inline-6d319e71fe1f">
                                          </span></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-cb3a2164388b">C.</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="10">
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-97f71f169000"><b>Details of Interest Payment to
                                                Taxpayers enjoying Preferential
                                                Rates (i.e. PEZA Registered
                                                Enterprises)</b></span>
                                          </div>
                                          <div class="wh-inline-a30033456d9a"></div></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a"></div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Treaty Code</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><span class="wh-inline-97f71f169000">ATC</span></td>
                                        <td> </td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Total Interest</span>
                                          </div></td>
                                        <td> </td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Tax Rate</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="2"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000">Tax Required to be Withheld</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                        </td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">30</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt30" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={2} size={5} />
                                          </div></td>
                                        <td class="wh-inline-dbffcadc9c4a"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">30A</span></b></span></td>
                                        <td class="wh-inline-6eaafb4418a0"><PrintText {model} id="frm1602:txt30A" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={5} size={5} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">30B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt30B" class="wh-inline-a2ee037606c1 wh-source-size-15" maxlength={15} size={15} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">30C</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt30C" class="wh-inline-a2ee037606c1 wh-source-size-3" maxlength={6} size={3} />
                                            <span class="wh-inline-cb3a2164388b">%</span>
                                          </div></td>
                                        <td class="wh-inline-6eaafb4418a0"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">30D</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-0fb026fca545"><PrintText {model} id="frm1602:txt30D" class="wh-inline-a2ee037606c1 wh-source-size-10" maxlength={12} size={10} /></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                        </td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">31</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                          <div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt31" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={2} size={5} />
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">31A</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><PrintText {model} id="frm1602:txt31A" class="wh-inline-a2ee037606c1 wh-source-size-5" maxlength={5} size={5} /></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">31B</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-9cb088a595d0">
                                            <PrintText {model} id="frm1602:txt31B" class="wh-inline-a2ee037606c1 wh-source-size-15" maxlength={15} size={15} />
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">31C</span></b></span></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <PrintText {model} id="frm1602:txt31C" class="wh-inline-a2ee037606c1 wh-source-size-3" maxlength={6} size={3} />
                                            <span class="wh-inline-cb3a2164388b">%</span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">31D</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c"><PrintText {model} id="frm1602:txt31D" class="wh-inline-a2ee037606c1 wh-source-size-10" maxlength={12} size={10} /></td>
                                        <td class="wh-inline-bd4c5b120d8c">
                                        </td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">32</span></b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="9">
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-6d319e71fe1f"><b><span class="wh-inline-6d319e71fe1f"><span class="wh-inline-97f71f169000">Total Tax Required to be
                                                    Withheld Based on
                                                    Preferential Rates (Sum of
                                                    Items 30D to 31D)</span></span>
                                              </b>
                                            </span>
                                            <a id="btnSectionC">Section C</a>
                                          </div>
                                        </td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">32</span></b></span>
                                          <PrintText {model} id="frm1602:txt32" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} />
                                          <span class="wh-inline-6d319e71fe1f">
                                          </span></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-232ced7b40ab"><b>33</b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="9">
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Total (Sum of Items 26, 29
                                                &amp; 32)</span></span>
                                          </div>
                                          <div class="wh-inline-a30033456d9a"></div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">33</span></b></span>
                                          <PrintText {model} id="frm1602:txt33" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} />
                                          <span class="wh-inline-6d319e71fe1f">
                                          </span></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-232ced7b40ab"><b>34</b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="9">
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Less: Tax Remitted In Return
                                                Previously Filed, if this is an
                                                Amended Return</span></span>
                                          </div>
                                          <div class="wh-inline-a30033456d9a"></div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">34</span></b></span>
                                          <PrintText {model} id="frm1602:txt34" class="wh-inline-8d34e592c9dd wh-source-size-16" maxlength={25} size={16} />
                                          <span class="wh-inline-6d319e71fe1f">
                                          </span></td>
                                      </tr>
                                      <tr>
                                        <td><div class="wh-inline-a30033456d9a">
                                            <span class="wh-inline-232ced7b40ab"><b>35</b></span>
                                          </div></td>
                                        <td class="wh-inline-bd4c5b120d8c" colspan="9">
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-232ced7b40ab"><span class="wh-inline-cb3a2164388b">Tax Still Due/(Overremittance)</span></span>
                                          </div>
                                          <div class="wh-inline-a30033456d9a"></div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">35</span></b></span>
                                          <PrintText {model} id="frm1602:txt35" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} />
                                          <span class="wh-inline-6d319e71fe1f">
                                          </span></td>
                                      </tr>
                                      <tr>
                                        <td colspan="10"><div class="wh-inline-a30033456d9a"></div>
                                          <div class="wh-inline-9cb088a595d0">
                                            <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-ff387f3fe73f">
                                              <tbody><tr>
                                                  <td class="wh-inline-09f8b48ee243"><span class="wh-inline-6d319e71fe1f"><b><span class="wh-inline-511fb66ceecf">36</span></b></span>
                                                    <span class="wh-inline-6d319e71fe1f"><span class="wh-inline-cb3a2164388b"><span class="wh-inline-511fb66ceecf">Add: Penalties</span></span></span></td>
                                                  <td class="wh-inline-9f6aeb57750c"><div class="wh-inline-a30033456d9a">
                                                      <span class="wh-inline-97f71f169000">Surcharge</span>
                                                    </div></td>
                                                  <td class="wh-inline-80c99a796975"><div class="wh-inline-a30033456d9a">
                                                      <span class="wh-inline-97f71f169000">Interest</span>
                                                    </div></td>
                                                  <td class="wh-inline-4ed773e4ebb0"><div class="wh-inline-a30033456d9a">
                                                      <span class="wh-inline-97f71f169000">Compromise</span>
                                                    </div></td>
                                                </tr>
                                                <tr>
                                                  <td class="wh-inline-09f8b48ee243">
                                                  </td>
                                                  <td class="wh-inline-f26654323d67"><div class="wh-inline-a30033456d9a">
                                                      <span class="wh-inline-6d319e71fe1f"><b><span class="wh-inline-511fb66ceecf">36A</span></b>
                                                        <PrintText {model} id="frm1602:txt36A" class="wh-inline-8d34e592c9dd wh-source-size-15" maxlength={25} size={15} />
                                                      </span>
                                                    </div>
                                                  </td>
                                                  <td class="wh-inline-efa0cd7bdf9f"><div class="wh-inline-a30033456d9a">
                                                      <span class="wh-inline-6d319e71fe1f"><b><span class="wh-inline-511fb66ceecf">36B</span></b></span>
                                                      <span class="wh-inline-cb3a2164388b">
                                                        <PrintText {model} id="frm1602:txt36B" class="wh-inline-8d34e592c9dd wh-source-size-15" maxlength={25} size={15} />
                                                      </span>
                                                    </div></td>
                                                  <td class="wh-inline-79b217b8a25a"><div class="wh-inline-a30033456d9a">
                                                      <span class="wh-inline-6d319e71fe1f"><b><span class="wh-inline-511fb66ceecf">36C</span></b></span>
                                                      <span class="wh-inline-cb3a2164388b">
                                                        <PrintText {model} id="frm1602:txt36C" class="wh-inline-8d34e592c9dd wh-source-size-15" maxlength={25} size={15} />
                                                      </span>
                                                    </div></td>
                                                </tr>
                                              </tbody>
                                            </table>
                                          </div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">36D</span></b></span>
                                          <PrintText {model} id="frm1602:txt36D" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} />
                                        </td>
                                      </tr>
                                      <tr>
                                        <td colspan="10"><div class="wh-inline-a30033456d9a"></div>
                                          <div class="wh-inline-9cb088a595d0">
                                            <span class="wh-inline-232ced7b40ab"><b>37</b></span>
                                            <span class="wh-inline-97f71f169000">Total Amount Still
                                              Due/(Overremittance) (Sum of Items
                                              35 &amp; 36D)</span>
                                            <span class="wh-inline-232ced7b40ab">
                                            </span>
                                          </div>
                                          <div class="wh-inline-a30033456d9a"></div></td>
                                        <td><span class="wh-inline-97f71f169000"><b><span class="wh-inline-6d319e71fe1f">37</span></b></span>
                                          <PrintText {model} id="frm1602:txt37" class="wh-inline-a2ee037606c1 wh-source-size-16" maxlength={25} size={16} />
                                          <span class="wh-inline-6d319e71fe1f">
                                          </span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                  <div class="imgClass wh-inline-4817332da3ff">
                                    <table class="wh-inline-2cb8f6929cbe">
                                      <tbody><tr>
                                          <td colspan="2">I declare, under the penalties of
                                            perjury, that this return has been
                                            made in good faith, verified by me,
                                            and to the best of my knowledge and
                                            belief,
                                            <br />is true and correct, pursuant
                                            to the provisions of the National
                                            Internal Revenue Code, as amended,
                                            and the regulations issued under
                                            authority thereof.</td>
                                        </tr>
                                        <tr>
                                          <td><b>38</b>__________________________________________
                                            <br />Signature over Printed Name of
                                            Taxpayer/
                                            <br />Taxpayer Authorized
                                            Representative</td>
                                          <td><b>39</b>__________________________________________
                                            <br />Title/Position of the
                                            Signatory
                                            <br />
                                          </td>
                                        </tr>
                                        <tr>
                                          <td>__________________________________________
                                            <br />TIN of Tax Agent (if
                                            applicable)<br /></td>
                                          <td>__________________________________________
                                            <br />Tax Agent Accreditation No.
                                            (if applicable)<br /></td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </div>
                                  <div class="imgClass wh-inline-4817332da3ff">
                                    <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" id="frm1602:jurat" src="/forms/withholding/1602/1602_new.jpg" width="784"/>
                                  </div>
                                  <div class="imgClass wh-inline-4817332da3ff">
                                    <table class="wh-inline-446e9434da04">
                                      <tbody><tr>
                                          <td>Machine Validation/Revenue Official
                                            Receipt Details (If not filed with
                                            the bank)<br /><br /><br /><br /><br/><br /><br /><br /><br /></td>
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
                </div>
              </div>
              <br class="wh-inline-46067d4310d6" />
              <br /></td>
            <td class="wh-inline-3709648fafb2"><img alt="BIR form identifying mark" id="frm1602:bcsImg" src="/forms/withholding/shared/BCS.jpg"/></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <div class="withholding-print-page-content wh-page-1602-2" data-source-page="2">
    <div id="formPaper" data-source-form-frame>
    <div class="wh-inline-e8ed64de3156" id="sched1Div1602">
      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b1890878648f">
        <tbody><tr>
            <td class="wh-inline-b6bb3eceb96b" colspan="2">
              <hr class="wh-inline-5dfba9815e30" />
            </td>
          </tr>
          <tr>
            <td class="wh-inline-2d8e0b13e82f"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-cb3a2164388b">Schedule 1</span></b></span></td>
            <td class="wh-inline-e610c83f76b7"><span class="wh-inline-97f71f169000"><b><span class="wh-inline-cb3a2164388b">Summary of Interest/Yield Paid and Accrued for the Month</span></b></span></td>
          </tr>
          <tr>
            <td class="wh-inline-b6bb3eceb96b" colspan="2">
              <hr class="wh-inline-5dfba9815e30" />
            </td>
          </tr>
          <tr>
            <td colspan="2"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-b1890878648f">
                <tbody><tr>
                    <td colspan="2" rowspan="2"><div class="wh-inline-a30033456d9a">
                        <span class="wh-inline-97f71f169000"><b>PARTICULARS</b></span>
                      </div></td>
                    <td colspan="3"><div class="wh-inline-a30033456d9a">
                        <span class="wh-inline-97f71f169000"><b>BANKS</b></span>
                      </div></td>
                    <td class="wh-inline-eb9f896c6842" rowspan="2"><div class="wh-inline-a30033456d9a">
                        <span class="wh-inline-97f71f169000"><b>Institutions<br />
                            Other than Banks<br /></b></span>
                      </div></td>
                  </tr>
                  <tr>
                    <td class="wh-inline-5c688d438f95"><div class="wh-inline-a30033456d9a">
                        <span class="wh-inline-97f71f169000">Regular<br />
                          Banking Unit<br /></span>
                      </div></td>
                    <td class="wh-inline-0c4ea62542fe"><div class="wh-inline-a30033456d9a">
                        <span class="wh-inline-97f71f169000">Foreign Currency<br />
                          Deposit Unit<br /></span>
                      </div></td>
                    <td class="wh-inline-020751d90ce2"><div class="wh-inline-a30033456d9a">
                        <span class="wh-inline-97f71f169000">Total</span>
                      </div></td>
                  </tr>
                  <tr>
                    <td colspan="6"><span class="wh-inline-97f71f169000">1 On</span>
                      <span class="wh-inline-97f71f169000">Deposit Liabilities</span></td>
                  </tr>
                  <tr>
                    <td class="wh-inline-149f36d2e133"> </td>
                    <td class="wh-inline-3476ba68144e"><span class="wh-inline-97f71f169000">Taxable</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg1" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign1" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal1C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst1" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Exempt</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg2" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign2" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal2C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst2" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td colspan="6"><span class="wh-inline-97f71f169000">2 On</span>
                      <span class="wh-inline-97f71f169000">Bills Payables/Borrowed Funds</span></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Taxable</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg3" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign3" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal3C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst3" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Exempt</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg4" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign4" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal4C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst4" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td colspan="6"><span class="wh-inline-97f71f169000">3 Long</span>
                      <span class="wh-inline-97f71f169000">Term Deposit on Investment</span></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Four (4) years to less than five (5) years</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg5" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign5" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal5C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst5" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Three (3) years to less than four (4) years</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg6" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign6" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal6C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst6" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Less than threee (3) years</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg7" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign7" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal7C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst7" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Exempt</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg8" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign8" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal8C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst8" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td colspan="6"><span class="wh-inline-97f71f169000">4 Others</span></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Taxable</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg9" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign9" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal9C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst9" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td> </td>
                    <td><span class="wh-inline-97f71f169000">Exempt</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtReg10" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtForeign10" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotal10C" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtInst10" class="wh-inline-8d34e592c9dd wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                  <tr>
                    <td colspan="2"><span class="wh-inline-97f71f169000">Total Interest Expense per Books/FS</span></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotalA" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotalB" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotalC" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                    <td><div class="wh-inline-a30033456d9a">
                        <PrintText {model} id="frm1602:txtTotalD" class="wh-inline-a2ee037606c1 wh-source-size-17" maxlength={25} size={17} />
                      </div></td>
                  </tr>
                </tbody>
              </table></td>
          </tr>
        </tbody>
      </table>
    </div>
    </div>
  </div>
  <ContinuationPages code="1602" {model} />
</article>
