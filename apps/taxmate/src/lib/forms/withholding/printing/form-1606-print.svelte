<script module lang="ts">
  import type { PrintBinding } from "#lib/printing/withholding-print-model.ts";
  import { withholdingPrintFields } from "#lib/printing/withholding-print-bindings.ts";

  const { blank, choices, select, values, zeroAmounts } = withholdingPrintFields("frm1606:");
  export const printBindings: readonly PrintBinding[] = [
    ...blank("txtDateMonth", "txtDateDay", "txtDateYear"),
    ...choices("j_id217", { "j_id217:_1": "Y", "j_id217:_2": "N" }, "j_id217:_2"),
    ...values("0", "txtSheets"),
    ...choices("j_id252", { "j_id252:_1": "Y", "j_id252:_2": "N" }),
    ...blank("txtTIN1", "txtTIN2", "txtTIN3", "txtBranchCode"),
    { id: "rdoSelect", key: "frm1606:txtRDOCode" },
    ...blank("txtTINS1", "txtTINS2", "txtTINS3", "txtBranchCodeS"),
    { id: "rdoSelect2", key: "frm1606:sellerRdo" },
    ...blank("txtBuyerName", "txtSellerName", "txtBuyerAddress", "txtSellerAddress"),
    ...values("WI155", "txt13"),
    { id: "frm1606:optATC13_2", source: "frm1606:optATC13", choice: "WI155", checked: false },
    ...values("WC155", "txt13C"),
    { id: "frm1606:optATC13_3", source: "frm1606:optATC13", choice: "WC155", checked: false },
    ...choices("j_id392", { "j_id392:_1": "P", "j_id392:_2": "G" }),
    ...choices("j_id393", {
      "j_id393:_1": "R", "j_id393:_3": "C", "j_id393:_5": "CR", "j_id393_8": "",
    }),
    ...blank("j_id393_7"),
    ...choices("j_id393", { "j_id393:_2": "A", "j_id393:_4": "I", "j_id393:_6": "CC" }),
    ...blank("txtLocation"),
    { id: "rdoSelect3", key: "frm1606:propertyRdo" },
    ...blank("txtTCT", "txtArea", "txtTaxDC", "txtOthers"),
    ...choices("j_id394", { "j_id394:_1": "Y", "j_id394:_2": "N" }),
    ...choices("rdTreaty", { "rdTreaty:_1": "Y", "rdTreaty:_2": "N" }, "rdTreaty:_2"),
    select("selTreaty", "", { "0": "International Tax Treaty", "1": "Special Law", "": "" }),
    ...choices("j_id395", {
      "j_id395:_1": "CS", "j_id395:_4": "FS", "j_id395:_2": "E", "j_id395:_5": "O",
      "j_id395:_3": "IS",
    }),
    ...blank(
      "txtOthers20", "txtSelling", "txtCost", "txtMortgage", "txtTotalP", "txtAmount",
      "txtTotalN",
    ),
    { id: "frm1606:opt27A", source: "frm1606:opt27A", choice: "", checked: false },
    ...blank("txtFMVLand"),
    { id: "frm1606:opt27C", source: "frm1606:opt27C", choice: "", checked: false },
    ...blank("txtFMVZonal"),
    { id: "frm1606:opt27B", source: "frm1606:opt27B", choice: "", checked: false },
    ...blank("txtFMVImprovements"),
    { id: "frm1606:opt27D", source: "frm1606:opt27D", choice: "", checked: false },
    ...blank("txtFMVBIR"),
    { id: "frm1606:opt28A", source: "frm1606:opt28", choice: "", checked: false },
    ...zeroAmounts("txtGross"),
    { id: "frm1606:opt28D", source: "frm1606:opt28", choice: "", checked: false },
    ...zeroAmounts("txtInstallment"),
    { id: "frm1606:opt28B", source: "frm1606:opt28", choice: "", checked: false },
    ...zeroAmounts("txtFMVLI"),
    { id: "frm1606:opt28E", source: "frm1606:opt28", choice: "", checked: false },
    ...blank("txtOtherss28E"),
    ...zeroAmounts("txtOthers28E"),
    { id: "frm1606:opt28C", source: "frm1606:opt28", choice: "", checked: false },
    ...zeroAmounts("txtBid"),
    ...choices("SpecialLaw", { "Habitual_1": "Y", "Habitual_2": "N" }),
    ...zeroAmounts("txtTax"),
    select("txtTaxRate", "", {
      "0": "0%", "3": "3%", "5": "5%", "6": "6%", "": "Select Tax Rate", "1.5": "1.5%",
    }),
    ...zeroAmounts(
      "txtTaxR", "txtLess", "txtTaxDue", "txtSurcharge", "txtInterest", "txtCompromise",
      "txtTotalPenalties", "txtTotal",
    ),
    ...choices("opt37", { "opt37:_1": "R", "opt37:_2": "I" }),
  ];
</script>

<script lang="ts">
  import PrintCheck from "./print-check.svelte";
  import ContinuationPages from "./continuation-pages.svelte";
  import PrintText from "./print-text.svelte";
  import { createWithholdingPrintModel } from "#lib/printing/withholding-print-model.ts";
  let { values }: { values: Record<string, string> } = $props();
  const model = $derived(
    createWithholdingPrintModel("1606", values, printBindings),
  );
</script>

<article class="withholding-print" data-form-code="1606" aria-label="BIR Form 1606 print preview">
  <div class="withholding-print-page-content wh-page-1606-1" data-source-page="1">
    <div class="original-withholding-form wh-inline-5bbf640ad348" id="wrapper">
      <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-8e5d56cfde8a">
        <tbody><tr><td>
              <div id="formPaper">
                <div id="mainContent">
                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-1d30445fc3dd">
                    <tbody><tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-bd1f97009d2f">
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
                                <td class="wh-inline-010dac213b4c">
                                  <span class="wh-inline-8e2526521e8c">
                                    Withholding Tax<br /> Remittance Return</span>
                                </td>
                                <td class="wh-inline-17b28d4523d2">
                                  <span class="wh-inline-429482632af7">BIR Form No.<br /></span>
                                  <span class="wh-inline-c1d61ad77e0f">1606<br /></span>
                                  <span class="wh-inline-429482632af7">July 1999 (ENCS)</span>
                                </td></tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                      <tr>
                        <td>
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                            <tbody><tr>
                                <td class="wh-inline-5c2334f2390e" colspan="4"><span class="wh-inline-97f71f169000">For Onerous Transfer of Real Property Other<br/>than Capital Asset (Including Taxable and
                                    Exempt)</span></td>
                              </tr>
                              <tr>
                                <td class="tblFormTd wh-inline-471d948bf274" rowspan="2">
                                  <table class="wh-inline-e3594b8545de">
                                    <tbody><tr>
                                        <td class="wh-inline-ec4a7ffd163d"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-5cd6dbdd315d">
                                            <tbody><tr>
                                                <td class="wh-inline-65d1fb1d72a7"><span class="wh-inline-3d3a68672c3c">1</span></td>
                                                <td class="wh-inline-964c0ba7507f"><span class="wh-inline-cb3a2164388b">Date of Transaction
                                                    (MM/DD/YYYY)
                                                  </span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td class="wh-inline-f3814c9ac00b"><PrintText {model} id="frm1606:txtDateMonth" class="wh-inline-386bb5d6139a wh-source-size-2" maxlength={2} size={2} />
                                          <PrintText {model} id="frm1606:txtDateDay" class="wh-inline-386bb5d6139a wh-source-size-2" maxlength={2} size={2} />
                                          <PrintText {model} id="frm1606:txtDateYear" class="wh-inline-386bb5d6139a wh-source-size-4" maxlength={4} size={4} />
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-c82af1f85dea">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-78a25bb5a3b6">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">2</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Amended Return?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <fieldset class="iceSelOneRb-dis fieldText1-dis wh-inline-3276beb56669" id="frm1606:j_id217">
                                            <div class="wh-inline-21bb1b004c5b">
                                              <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-5f9cf6d35dfd">
                                                <tbody>
                                                  <tr>
                                                    <td><PrintCheck {model} type="radio" id="frm1606:j_id217:_1" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-29f23e97af51">Yes</span>
                                                    </td>
                                                    <td><PrintCheck {model} type="radio" id="frm1606:j_id217:_2" /><span class="iceSelOneRb-dis fieldText1-dis-dis wh-inline-29f23e97af51">No</span></td>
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
                                <td class="tblFormTd wh-inline-8bd197d67f7d">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-60de613542b1">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">3</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">No. of Sheets Attached?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td><PrintText {model} id="frm1606:txtSheets" class="iceInpTxt-dis wh-inline-386bb5d6139a wh-source-size-4" maxlength={2} size={4} /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-dbb17c3c8c91">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-ad6de52c752d">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">4</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Any Taxes Withheld?</span></td>
                                      </tr>
                                      <tr>
                                        <td> </td>
                                        <td>
                                          <fieldset class="iceSelOneRb fieldText1 wh-inline-3276beb56669" id="frm1606:j_id252">
                                            <div class="wh-inline-21bb1b004c5b">
                                              <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-adde46d40e1e">
                                                <tbody>
                                                  <tr>
                                                    <td><PrintCheck {model} type="radio" id="frm1606:j_id252:_1" /><span class="wh-inline-29f23e97af51">Yes</span>
                                                    </td>
                                                    <td><PrintCheck {model} type="radio" id="frm1606:j_id252:_2" /><span class="wh-inline-29f23e97af51">No</span></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                            <tbody><tr>
                                <td class="tblFormTdPart">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-c52635e25427">
                                    <tbody><tr>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-58b9a1c49c91">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a6e580c8952c">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">5</span></td>
                                        <td>
                                          <span class="wh-inline-cb3a2164388b">TIN Buyer
                                          </span>
                                          <span class="wh-inline-649b1ec8a1ed">
                                            <PrintText {model} id="frm1606:txtTIN1" class="wh-source-size-4" maxlength={3} size={4} />
                                            <PrintText {model} id="frm1606:txtTIN2" class="wh-source-size-4" maxlength={3} size={4} />
                                            <PrintText {model} id="frm1606:txtTIN3" class="wh-source-size-4" maxlength={3} size={4} />
                                            <PrintText {model} id="frm1606:txtBranchCode" class="wh-source-size-4" maxlength={5} size={4} />
                                          </span>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-90672b3573c1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-50a33e81d5e7">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">6</span><span class="wh-inline-cb3a2164388b">RDO Code
                                          </span></td>
                                        <td data-field-id="rdoSelect" id="rdoSelect">{model.text["rdoSelect"] ?? ""}</td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-58b9a1c49c91">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a6e580c8952c">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">7</span></td>
                                        <td>
                                          <span class="wh-inline-cb3a2164388b">TIN Seller
                                          </span>
                                          <span class="wh-inline-649b1ec8a1ed">
                                            <PrintText {model} id="frm1606:txtTINS1" class="wh-source-size-4" maxlength={3} size={4} />
                                            <PrintText {model} id="frm1606:txtTINS2" class="wh-source-size-4" maxlength={3} size={4} />
                                            <PrintText {model} id="frm1606:txtTINS3" class="wh-source-size-4" maxlength={3} size={4} />
                                            <PrintText {model} id="frm1606:txtBranchCodeS" class="wh-source-size-3" maxlength={5} size={3} />
                                          </span>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-90672b3573c1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-2d3d3b3b109e">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">8</span><span class="wh-inline-cb3a2164388b">RDO Code
                                          </span></td>
                                        <td data-field-id="rdoSelect2" id="rdoSelect2">{model.text["rdoSelect2"] ?? ""}</td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-ee18e890dfc1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-e1174e00114b"><span class="wh-inline-3d3a68672c3c">9</span></td>
                                                <td><span class="wh-inline-cb3a2164388b">Buyer's Name (Last Name,
                                                    First Name, Middle Name for
                                                    Individual) /(Registered
                                                    Name for Non-Individual)</span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1606:txtBuyerName" class="wh-source-size-70" maxlength={50} size={70} /></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-ee18e890dfc1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-e1174e00114b"><span class="wh-inline-3d3a68672c3c">10</span></td>
                                                <td><span class="wh-inline-cb3a2164388b">Seller's Name (Last Name,
                                                    First Name, Middle Name for
                                                    Individual) /(Registered
                                                    Name for Non-Individual)</span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1606:txtSellerName" class="wh-source-size-70" maxlength={50} size={70} /></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-ee18e890dfc1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">11</span></td>
                                                <td><span class="wh-inline-cb3a2164388b">Buyer's Registered Address</span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1606:txtBuyerAddress" class="wh-source-size-70" maxlength={70} size={70} /></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-ee18e890dfc1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                    <tbody><tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">12</span></td>
                                                <td><span class="wh-inline-cb3a2164388b">Seller's Registered Address</span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-a59fee5fdb05">
                                            <tbody><tr>
                                                <td class="wh-inline-6b6ee2d44756">
                                                </td>
                                                <td><PrintText {model} id="frm1606:txtSellerAddress" class="wh-source-size-70" maxlength={70} size={70} /></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-6089e969e223">
                            <tbody><tr>
                                <td class="tblFormTd wh-inline-e3a92676a5e3">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f7ec0b452c89">
                                    <tbody><tr>
                                        <td class="wh-inline-9c731d66133c">
                                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-3bd89d8c83ec">
                                            <tbody><tr>
                                                <td class="wh-inline-54122f538c2b"><span class="wh-inline-3d3a68672c3c">13</span></td>
                                                <td class="wh-inline-40993901f173"><span class="wh-inline-cb3a2164388b">ATC
                                                  </span></td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        </td>
                                      </tr>
                                      <tr>
                                        <td class="wh-inline-6b6ee2d44756">
                                        </td>
                                        <td class="wh-inline-711146ff7a33"><PrintText {model} id="frm1606:txt13" class="wh-inline-0467954d6d1a wh-source-size-6" maxlength={5} size={6} /></td>
                                        <td><span class="wh-inline-cb3a2164388b">Individual</span></td>
                                        <td>
                                          <PrintCheck {model} type="radio" id="frm1606:optATC13_2" />
                                          <span> </span>
                                        </td>
                                        <td class="wh-inline-6b6ee2d44756">
                                        </td>
                                        <td class="wh-inline-711146ff7a33">
                                          <PrintText {model} id="frm1606:txt13C" class="iceInpTxt-dis wh-inline-0467954d6d1a wh-source-size-6" maxlength={5} size={6} />
                                        </td>
                                        <td><span class="wh-inline-cb3a2164388b">Corporation</span></td>
                                        <td>
                                          <PrintCheck {model} type="radio" id="frm1606:optATC13_3" />
                                          <span> </span>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td class="tblFormTd wh-inline-ee18e890dfc1">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-685f44701fdb">
                                    <tbody><tr>
                                        <td class="wh-inline-457aefb99927"><span class="wh-inline-3d3a68672c3c">14</span><span class="wh-inline-cb3a2164388b">Category of Withholding Agent</span></td>
                                      </tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-a30033456d9a">
                                            <fieldset class="iceSelOneRb fieldText1 wh-inline-7fd6a82bf39e" id="frm1606:j_id392">
                                              <div class="wh-inline-21bb1b004c5b">
                                                <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-861a201fb405">
                                                  <tbody>
                                                    <tr>
                                                      <td><PrintCheck {model} type="radio" id="frm1606:j_id392:_1" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Private</span>
                                                      </td>
                                                      <td><PrintCheck {model} type="radio" id="frm1606:j_id392:_2" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Government</span></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                            <tbody><tr><td class="tblFormTd wh-inline-3709648fafb2">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f8a420c4889b">
                                    <tbody><tr>
                                        <td class="wh-inline-ca035724ca76">
                                          <span class="wh-inline-3d3a68672c3c">15
                                          </span><span class="wh-inline-cb3a2164388b">Classification of Property</span></td></tr>
                                      <tr>
                                        <td>
                                          <div class="wh-inline-9cb088a595d0">
                                            <fieldset class="iceSelOneRb fieldText1 wh-inline-b6742c73e657" id="frm1606:j_id393">
                                              <div class="wh-inline-3c6b86f56de1">
                                                <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-09fdaa189848">
                                                  <tbody>
                                                    <tr>
                                                      <td>
                                                        <PrintCheck {model} type="radio" id="frm1606:j_id393:_1" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Residential</span>
                                                      </td>
                                                      <td><PrintCheck {model} type="radio" id="frm1606:j_id393:_3" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Commercial</span></td>
                                                      <td><PrintCheck {model} type="radio" id="frm1606:j_id393:_5" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">
                                                          Condominium
                                                          Residential
                                                        </span></td>
                                                      <td><span class="wh-inline-e8056ff2b0b8">
                                                          Others (Specify) <PrintCheck {model} type="radio" id="frm1606:j_id393_8" /></span></td>
                                                      <td>
                                                        <PrintText {model} id="frm1606:j_id393_7" class="wh-source-size-30" maxlength={60} size={30} /></td>
                                                    </tr><tr>
                                                      <td>
                                                        <PrintCheck {model} type="radio" id="frm1606:j_id393:_2" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Agricultural</span></td>
                                                      <td><PrintCheck {model} type="radio" id="frm1606:j_id393:_4" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Industrial</span></td>
                                                      <td><PrintCheck {model} type="radio" id="frm1606:j_id393:_6" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Condominium Commercial</span></td>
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
                              </tr></tbody>
                          </table>
                        </td>
                      </tr>
                      <tr> </tr></tbody>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                    <tbody>
                      <tr>
                        <td class="tblFormTd wh-inline-59f6faf86071">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-13fef044298f">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-13fef044298f">
                                    <tbody><tr>
                                        <td class="wh-inline-e1174e00114b"><span class="wh-inline-3d3a68672c3c">16</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Location of the Property</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-13fef044298f">
                                    <tbody><tr>
                                        <td class="wh-inline-6b6ee2d44756">
                                        </td>
                                        <td><PrintText {model} id="frm1606:txtLocation" class="wh-source-size-125" maxlength={125} size={125} /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-a182ef012cdc">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-670cf89ea7a1">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-670cf89ea7a1">
                                    <tbody><tr>
                                        <td class="wh-inline-e1174e00114b"><span class="wh-inline-3d3a68672c3c">16A</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">RDO Code</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-670cf89ea7a1">
                                    <tbody><tr>
                                        <td class="wh-inline-6b6ee2d44756">
                                        </td>
                                        <td data-field-id="rdoSelect3" id="rdoSelect3">{model.text["rdoSelect3"] ?? ""}</td>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                    <tbody><tr><td class="tblFormTd wh-inline-ee18e890dfc1">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f8a420c4889b">
                            <tbody><tr>
                                <td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f8a420c4889b">
                                    <tbody><tr>
                                        <td class="wh-inline-6e606d24db7d"><span class="wh-inline-3d3a68672c3c">17</span></td>
                                        <td><span class="wh-inline-cb3a2164388b">Brief Description of the Property</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr><td>
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f8a420c4889b">
                                    <tbody><tr>
                                        <td class="wh-inline-6b6ee2d44756">
                                        </td>
                                        <td><span class="wh-inline-cb3a2164388b">TCT/OCT/CCT No.
                                          </span></td>
                                        <td><PrintText {model} id="frm1606:txtTCT" class="wh-source-size-20" maxlength={20} size={20} /></td>
                                        <td><span class="wh-inline-cb3a2164388b">Area Sold (sq. m)</span></td>
                                        <td><PrintText {model} id="frm1606:txtArea" class="wh-source-size-20" maxlength={20} size={20} /></td>
                                        <td><span class="wh-inline-cb3a2164388b">Tax Dec. No.</span></td>
                                        <td><PrintText {model} id="frm1606:txtTaxDC" class="wh-source-size-20" maxlength={25} size={20} /></td>
                                        <td><span class="wh-inline-cb3a2164388b">Others</span></td>
                                        <td><PrintText {model} id="frm1606:txtOthers" class="wh-source-size-25" maxlength={25} size={25} /></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr></tbody>
                          </table>
                        </td>
                      </tr></tbody>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-6089e969e223">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-bf74ab1c33c3">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-0df79e7d5f26">
                            <tbody><tr>
                                <td class="wh-inline-605548cec216"><span class="wh-inline-3d3a68672c3c">18</span><span class="wh-inline-cb3a2164388b">Does the selling price cover more than one
                                    property?</span></td>
                              </tr>
                              <tr>
                                <td>
                                  <div class="wh-inline-9cb088a595d0">
                                    <fieldset class="iceSelOneRb fieldText1 wh-inline-3c077a66fcca" id="frm1606:j_id394">
                                      <div class="wh-inline-21bb1b004c5b">
                                        <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-b63aacdca7b1">
                                          <tbody>
                                            <tr>
                                              <td><PrintCheck {model} type="radio" id="frm1606:j_id394:_1" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">Yes</span>
                                              </td>
                                              <td><PrintCheck {model} type="radio" id="frm1606:j_id394:_2" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">No</span></td>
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
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-8ed440489579">
                            <tbody><tr>
                                <td class="wh-inline-6ebe5801530e"><span class="wh-inline-3d3a68672c3c">19</span><span class="wh-inline-cb3a2164388b">Are you availing of tax relief under an
                                    International Tax Treaty or Special Law?</span></td>
                              </tr>
                              <tr>
                                <td>
                                  <div class="wh-inline-543e7ee03487">
                                    <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-46d4f2462766">
                                      <tbody>
                                        <tr>
                                          <td>
                                            <PrintCheck {model} type="radio" id="frm1606:rdTreaty:_1" /><span class="wh-inline-e8056ff2b0b8">Yes</span>
                                          </td>
                                          <td><PrintCheck {model} type="radio" id="frm1606:rdTreaty:_2" /><span class="wh-inline-e8056ff2b0b8">No</span></td>
                                        </tr>
                                      </tbody>
                                    </table>
                                  </div>
                                  <div class="wh-inline-7f668dfea198">
                                    If yes, specify
                                    <span aria-label="selTreaty" class="labels wh-print-select wh-inline-3276beb56669" data-field-id="frm1606:selTreaty" data-print-control="select" id="frm1606:selTreaty">{model.text["frm1606:selTreaty"] ?? ""}</span>
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-6089e969e223">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-bf74ab1c33c3">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-38a3c9b50bf7">
                            <tbody><tr>
                                <td class="wh-inline-605548cec216"><span class="wh-inline-3d3a68672c3c">20</span><span class="wh-inline-cb3a2164388b">Description of Transaction (Mark one box
                                    only)</span></td>
                              </tr>
                              <tr>
                                <td>
                                  <div class="wh-inline-9cb088a595d0">
                                    <fieldset class="iceSelOneRb fieldText1 wh-inline-c6bd1caffc74" id="frm1606:j_id395">
                                      <div class="wh-inline-3c6b86f56de1">
                                        <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb fieldText1 wh-inline-3436d499d063">
                                          <tbody>
                                            <tr>
                                              <td>
                                                <PrintCheck {model} type="radio" id="frm1606:j_id395:_1" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">
                                                  Cash Sale</span>
                                              </td>
                                              <td>
                                                <PrintCheck {model} type="radio" id="frm1606:j_id395:_4" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">
                                                  Foreclosure Sale</span></td>
                                            </tr><tr>
                                              <td>
                                                <PrintCheck {model} type="radio" id="frm1606:j_id395:_2" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">
                                                  Exempt</span></td>
                                              <td>
                                                <PrintCheck {model} type="radio" id="frm1606:j_id395:_5" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">
                                                  Others</span></td>
                                            </tr>
                                            <tr>
                                              <td>
                                                <PrintCheck {model} type="radio" id="frm1606:j_id395:_3" /><span class="iceSelOneRb fieldText1 wh-inline-e8056ff2b0b8">
                                                  Installment Sale</span></td>
                                            </tr>
                                          </tbody>
                                        </table>
                                      </div>
                                    </fieldset>
                                  </div>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-cb3a2164388b">If Exempt, or Others, specify</span><PrintText {model} id="frm1606:txtOthers20" class="wh-source-size-30" maxlength={60} size={30} /></td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-d206ab5dfe1d">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-c200bb783c8b">
                            <tbody><tr>
                                <td class="wh-inline-6ebe5801530e"><span class="wh-inline-3d3a68672c3c">
                                  </span><span class="wh-inline-cb3a2164388b">For Installment Sale:</span></td>
                              </tr>
                              <tr>
                                <td>
                                  <div class="wh-inline-22241cf749cb">
                                    <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-ab30ac46a0a9">
                                      <tbody>
                                        <tr>
                                          <td><span class="wh-inline-3d3a68672c3c">21</span><span class="wh-inline-cb3a2164388b">Selling Price</span></td><td><PrintText {model} id="frm1606:txtSelling" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={40} size={20} /></td>
                                        </tr>
                                        <tr>
                                          <td><span class="wh-inline-3d3a68672c3c">22</span><span class="wh-inline-cb3a2164388b">Cost and Other Expenses</span></td><td><PrintText {model} id="frm1606:txtCost" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={40} size={20} /></td>
                                        </tr>
                                        <tr>
                                          <td><span class="wh-inline-3d3a68672c3c">23</span><span class="wh-inline-cb3a2164388b">Mortgage Assumed</span></td><td><PrintText {model} id="frm1606:txtMortgage" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={40} size={20} /></td>
                                        </tr>
                                        <tr>
                                          <td><span class="wh-inline-3d3a68672c3c">24</span><span class="wh-inline-cb3a2164388b">
                                              Total Payments during the Initial
                                              Year
                                            </span></td><td><PrintText {model} id="frm1606:txtTotalP" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={40} size={20} /></td>
                                        </tr>
                                        <tr>
                                          <td><span class="wh-inline-3d3a68672c3c">25</span><span class="wh-inline-cb3a2164388b">Amount of Installment this Month</span></td><td><PrintText {model} id="frm1606:txtAmount" class="wh-inline-386bb5d6139a wh-source-size-20" maxlength={40} size={20} /></td>
                                        </tr>
                                        <tr>
                                          <td><span class="wh-inline-3d3a68672c3c">26</span><span class="wh-inline-cb3a2164388b">
                                              Total No. of Installments in the
                                              Contract
                                            </span></td><td><PrintText {model} id="frm1606:txtTotalN" class="wh-inline-386bb5d6139a wh-source-size-10" maxlength={20} size={10} /></td>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-6089e969e223">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-82fe4627b962">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-dfaea5872987">
                            <tbody><tr>
                                <td class="wh-inline-605548cec216">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-9e8c6b09cb09">
                                    <tbody><tr>
                                        <td class="wh-inline-7c23c461658f"><span class="wh-inline-3d3a68672c3c">27</span><span class="wh-inline-cb3a2164388b">Fair Market Value (FMV) - Valuation
                                            at the time of the Contract</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">27A</span><PrintCheck {model} type="checkbox" id="frm1606:opt27A" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">FMV of Land per latest Tax Declaration</span></td><td><PrintText {model} id="frm1606:txtFMVLand" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">27C</span><PrintCheck {model} type="checkbox" id="frm1606:opt27C" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">FMV of Land as determined by BIR
                                    Commissioner (zonal value)
                                  </span></td><td><PrintText {model} id="frm1606:txtFMVZonal" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                              </tr>
                              <tr>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">27B</span><PrintCheck {model} type="checkbox" id="frm1606:opt27B" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">FMV of Improvements per latest Tax Dec.</span></td><td><PrintText {model} id="frm1606:txtFMVImprovements" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">27D</span><PrintCheck {model} type="checkbox" id="frm1606:opt27D" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">
                                    FMV of Improvements as determined by BIR
                                    Commissioner (BIR Rules)
                                  </span></td><td><PrintText {model} id="frm1606:txtFMVBIR" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-6089e969e223">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-82fe4627b962">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-dfaea5872987">
                            <tbody><tr>
                                <td class="wh-inline-7c23c461658f">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-dce8f727ebb3">
                                    <tbody><tr>
                                        <td class="wh-inline-7c23c461658f"><span class="wh-inline-3d3a68672c3c">28</span><span class="wh-inline-cb3a2164388b">Determination of Taxable Base
                                          </span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">28A</span><PrintCheck {model} type="radio" id="frm1606:opt28A" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">Gross Selling Price</span></td><td><PrintText {model} id="frm1606:txtGross" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">28D</span><PrintCheck {model} type="radio" id="frm1606:opt28D" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">
                                    Installment Collected (For  Installment Sale
                                    excluding interest)
                                  </span></td><td><PrintText {model} id="frm1606:txtInstallment" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                              </tr>
                              <tr>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">28B</span><PrintCheck {model} type="radio" id="frm1606:opt28B" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">Fair Market Value of Land and Improvement</span></td><td><PrintText {model} id="frm1606:txtFMVLI" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">28E</span><PrintCheck {model} type="radio" id="frm1606:opt28E" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">Others (Specify)</span></td><td><PrintText {model} id="frm1606:txtOtherss28E" class="wh-source-size-20" maxlength={40} size={20} /></td><td><PrintText {model} id="frm1606:txtOthers28E" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-cb3a2164388b">
                                    (Sum of 27A &amp; 27B/ 27C &amp; 27D/ 27B
                                    &amp; 27C/27A &amp; 27D, whichever is
                                    higher)
                                  </span></td>
                              </tr>
                              <tr>
                                <td>
                                  <span class="wh-inline-cb3a2164388b">28C</span><PrintCheck {model} type="radio" id="frm1606:opt28C" /><span> </span>
                                  <span class="wh-inline-cb3a2164388b">Bid Price (For Foreclosure Sale)</span></td><td><PrintText {model} id="frm1606:txtBid" class="wh-inline-8f8becd47f5e wh-source-size-20" maxlength={40} size={20} /></td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-adc2f0ddcdae">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-5bb79ad215e4">
                            <tbody><tr>
                                <td class="wh-inline-6ebe5801530e"><span class="wh-inline-3d3a68672c3c">29</span><span class="wh-inline-cb3a2164388b">Is the seller habitually engaged in real
                                    estate business?</span>
                                </td>
                              </tr>
                              <tr>
                                <td>
                                  <div class="wh-inline-21bb1b004c5b">
                                    <table border="0" cellpadding="0" cellspacing="0" class="iceSelOneRb-dis fieldText1-dis wh-inline-f8a420c4889b">
                                      <tbody>
                                        <tr>
                                          <td><PrintCheck {model} type="radio" id="frm1606:Habitual_1" /><span class="wh-inline-29f23e97af51">Yes</span>
                                          </td>
                                          <td><PrintCheck {model} type="radio" id="frm1606:Habitual_2" /><span class="wh-inline-29f23e97af51">No</span></td>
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
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-3709648fafb2">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-f8a420c4889b">
                            <tbody><tr>
                                <td class="wh-inline-605548cec216">
                                  <span class="wh-inline-3d3a68672c3c">Part II</span></td>
                                <td class="wh-inline-605548cec216">
                                  <span class="wh-inline-49ec19b928db">Computation of Tax</span></td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                    <tbody><tr>
                        <td class="tblFormTd">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-adba512612cc">
                            <tbody><tr>
                                <td class="wh-inline-ddeef09a9a23"><span class="wh-inline-3d3a68672c3c">30</span></td>
                                <td class="wh-inline-dd8759b400e4"><span class="wh-inline-cb3a2164388b">
                                  </span><span class="wh-inline-97f71f169000">Taxable Base (Item 28A or 28B, whichever is
                                    higher, for cash sale, or item 28C, or 28D,
                                    or 28E, whichever is applicable)</span></td>
                                <td class="wh-inline-f7c49be501ad"><div class="spacePadder"></div></td>
                                <td class="wh-inline-c8494597e7b2"><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">30</span>
                                    <PrintText {model} id="frm1606:txtTax" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} /></span></td>
                              </tr>
                              <tr>
                                <td class="wh-inline-ddeef09a9a23"><span class="wh-inline-3d3a68672c3c">31</span></td>
                                <td class="wh-inline-8217b972bd3b"><span class="wh-inline-cb3a2164388b">
                                  </span><span class="wh-inline-97f71f169000">Tax Rate</span></td>
                                <td class="wh-inline-f7c49be501ad"><div class="spacePadder"></div></td>
                                <td class="wh-inline-c8494597e7b2"><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">31</span>
                                    <span aria-label="txtTaxRate" class="labels wh-print-select wh-inline-0467954d6d1a" data-field-id="frm1606:txtTaxRate" data-print-control="select" id="frm1606:txtTaxRate">{model.text["frm1606:txtTaxRate"] ?? ""}</span></span></td>
                              </tr>
                              <tr>
                                <td class="wh-inline-ddeef09a9a23"><span class="wh-inline-3d3a68672c3c">32</span></td>
                                <td class="wh-inline-8217b972bd3b"><span class="wh-inline-cb3a2164388b">
                                  </span><span class="wh-inline-97f71f169000">Tax Required to be Withheld</span></td>
                                <td class="wh-inline-f7c49be501ad"><div class="spacePadder"></div></td>
                                <td class="wh-inline-c8494597e7b2"><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">32</span>
                                    <PrintText {model} id="frm1606:txtTaxR" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} /></span></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-3d3a68672c3c">33</span></td>
                                <td><span class="wh-inline-97f71f169000">
                                    Less: Tax Remitted in Return Previously
                                    Filed, if this is an amended return</span></td>
                                <td><div class="spacePadder"></div></td>
                                <td><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">33</span>
                                    <PrintText {model} id="frm1606:txtLess" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} /></span></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-3d3a68672c3c">34</span></td>
                                <td><span class="wh-inline-97f71f169000">Tax Still Due / (Overremittance)</span></td>
                                <td><div class="spacePadder"></div></td>
                                <td><span class="spacePadder"><span class="wh-inline-3d3a68672c3c">34</span>
                                    <PrintText {model} id="frm1606:txtTaxDue" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={25} size={20} /></span></td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-3d3a68672c3c">35</span></td>
                                <td colspan="2"><span class="wh-inline-cb3a2164388b">
                                    Add: Penalties</span></td>
                                <td> </td>
                              </tr>
                              <tr>
                                <td> </td>
                                <td colspan="2">
                                  <table class="wh-inline-e62c68f21445">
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
                                  <table class="wh-inline-ada19a6b314d">
                                    <tbody>
                                      <tr>
                                        <td class="wh-inline-e8d6739fc4b5">
                                          <span class="wh-inline-649b1ec8a1ed"><b>35A</b>
                                            <PrintText {model} id="frm1606:txtSurcharge" class="wh-inline-80ec55322565 wh-source-size-15" maxlength={25} size={15} />
                                          </span>
                                        </td>
                                        <td class="wh-inline-e8d6739fc4b5">
                                          <span class="wh-inline-649b1ec8a1ed"><b>35B</b>
                                            <PrintText {model} id="frm1606:txtInterest" class="wh-inline-386bb5d6139a wh-source-size-15" maxlength={25} size={15} />
                                          </span>
                                        </td>
                                        <td class="wh-inline-84a3bc4a33d3">
                                          <span class="wh-inline-649b1ec8a1ed"><b>35C</b>
                                            <PrintText {model} id="frm1606:txtCompromise" class="wh-inline-386bb5d6139a wh-source-size-15" maxlength={25} size={15} />
                                          </span>
                                        </td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                                <td>
                                  <div class="spacePadder">
                                    <span class="wh-inline-3d3a68672c3c">35D</span>
                                    <PrintText {model} id="frm1606:txtTotalPenalties" class="wh-inline-4e484176e7ea wh-source-size-20" maxlength={15} size={20} />
                                  </div>
                                </td>
                              </tr>
                              <tr>
                                <td><span class="wh-inline-3d3a68672c3c">36</span></td>
                                <td colspan="2"><span class="wh-inline-cb3a2164388b">
                                  </span><span class="wh-inline-97f71f169000">Total Amount Still Due/(Overremittance)
                                    (Sum of items 34 &amp; 35D)</span></td>
                                <td>
                                  <div class="spacePadder">
                                    <span class="wh-inline-3d3a68672c3c">36</span>
                                    <PrintText {model} id="frm1606:txtTotal" class="iceInpTxt-dis wh-inline-4e484176e7ea wh-source-size-20" maxlength={15} size={20} />
                                  </div>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                  <table border="0" cellpadding="0" cellspacing="0" class="tblForm wh-inline-3bac82a8df36">
                    <tbody><tr>
                        <td class="tblFormTd wh-inline-fdea18b1d752">
                          <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-deba0091af72">
                            <tbody><tr>
                                <td class="wh-inline-2f5651eb3f0d">
                                  <table border="0" cellpadding="0" cellspacing="0" class="wh-inline-7cd5aa7d8f65">
                                    <tbody><tr>
                                        <td class="wh-inline-995e8ec20ba3">
                                        </td>
                                        <td class="wh-inline-2e3ce3500fda"><span class="wh-inline-cb3a2164388b">
                                            If overremittance mark one box only:</span></td>
                                      </tr>
                                    </tbody>
                                  </table>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </td>
                        <td class="tblFormTd wh-inline-c8865c7f23a3"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-c330f779577d">
                            <tbody><tr>
                                <td class="wh-inline-7dd27f33c91b"><table border="0" cellpadding="0" cellspacing="0" class="wh-inline-d0605e243722">
                                    <tbody><tr>
                                        <td class="wh-inline-4508e61a96d4">
                                        </td>
                                        <td class="wh-inline-eb9f896c6842"><PrintCheck {model} type="radio" id="frm1606:opt37:_1" />
                                          <span class="wh-inline-cb3a2164388b">
                                            <span>To be refunded</span>
                                          </span>
                                        </td>
                                        <td class="wh-inline-f69ce0c39674"><PrintCheck {model} type="radio" id="frm1606:opt37:_2" />
                                          <span class="wh-inline-cb3a2164388b">
                                            <span>To be issued a Tax Credit
                                              Certificate</span>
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
                    </tbody>
                  </table>
                  <div class="imgClass wh-inline-55bf5a126da7">
                    <table class="wh-inline-5ccbd5dd0966">
                      <tbody><tr>
                          <td>I declare, under the penalties of perjury, that
                            this return has been made in good faith, verified by
                            me, and to the best of my knowledge and belief,
                            <br />is true and correct, pursuant to the
                            provisions of the National Internal Revenue Code, as
                            amended, and the regulations issued under authority
                            thereof.<br /></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                  <div class="imgClass wh-inline-55bf5a126da7">
                    <img alt="BIR form identifying mark" class="wh-inline-5dfba9815e30" id="frm1606:jurat" src="/forms/withholding/1606/1606_new.jpg" width="990"/>
                  </div>
                  <div class="imgClass wh-inline-55bf5a126da7">
                    <table class="wh-inline-55d4b5500669">
                      <tbody><tr>
                          <td>Machine Validation/Revenue Official Receipt Details
                            (If not filed with the bank)<br /><br /><br /><br/></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </td>
            <td class="wh-inline-3709648fafb2"><img alt="BIR form identifying mark" id="frm1606:bcsImg" src="/forms/withholding/shared/BCS.jpg"/></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <ContinuationPages code="1606" {model} />
</article>
