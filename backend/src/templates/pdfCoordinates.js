// Exact calibrated A4 (595.28 x 841.89 pt) coordinate configuration
// Measured directly from Page1TaxInvoiceDigital.pdf, Page2FormA2Digital.pdf,
// Page3AnnexureDigital.pdf, and Page4FEMADeclarationDigital.pdf
export const A4_WIDTH = 595.28;
export const A4_HEIGHT = 841.89;

export const PDF_COORDINATES = {
  page1: {
    company: {
      gstinNo: { x: 148, y: 759, maxWidth: 145, size: 8.5 },
      sacCode: { x: 148, y: 745, maxWidth: 145, size: 8.5 },
      stateCode: { x: 148, y: 731, maxWidth: 145, size: 8.5 },
      companyName: { x: 148, y: 716, maxWidth: 145, size: 8.5 },
      contactNo: { x: 148, y: 702, maxWidth: 145, size: 8.5 },
      address: { x: 148, y: 687, maxWidth: 145, size: 7.5 },
      emailId: { x: 148, y: 664, maxWidth: 145, size: 8.5 },
      invoiceNo: { x: 148, y: 649, maxWidth: 145, size: 8.5 },
      dateOfInvoice: { x: 148, y: 635, maxWidth: 145, size: 8.5 },
      manualBillRef: { x: 148, y: 621, maxWidth: 145, size: 8.5 },
      panNo: { x: 148, y: 606, maxWidth: 145, size: 8.5 },
      placeOfSupply: { x: 148, y: 591, maxWidth: 145, size: 8.5 },
      descriptionOfService: { x: 148, y: 577, maxWidth: 145, size: 8 },
      rbiLicenseNo: { x: 148, y: 562, maxWidth: 145, size: 8.5 },
      gstRefNo: { x: 148, y: 548, maxWidth: 145, size: 8.5 }
    },
    customer: {
      partyName: { x: 405, y: 745, maxWidth: 165, size: 8.5 },
      paxName: { x: 405, y: 731, maxWidth: 165, size: 8.5 },
      panNo: { x: 405, y: 716, maxWidth: 165, size: 8.5 },
      address: { x: 405, y: 702, maxWidth: 165, size: 7.5 },
      stateCode: { x: 405, y: 677, maxWidth: 165, size: 8.5 },
      gstinUin: { x: 405, y: 664, maxWidth: 165, size: 8.5 },
      contactNo: { x: 405, y: 649, maxWidth: 165, size: 8.5 },
      nationality: { x: 405, y: 635, maxWidth: 165, size: 8.5 },
      passportNo: { x: 405, y: 621, maxWidth: 165, size: 8.5 },
      countryToVisit: { x: 405, y: 606, maxWidth: 165, size: 8.5 },
      purposeOfVisit: { x: 405, y: 591, maxWidth: 165, size: 8.5 },
      paidByName: { x: 405, y: 577, maxWidth: 165, size: 8.5 },
      paidByPan: { x: 465, y: 556, maxWidth: 105, size: 8.5 }
    },
    itemRowY: 492,
    itemCols: {
      srNo: 45,
      currency: 88,
      si: 158,
      peAmount: 190,
      rate: 270,
      per: 325,
      taxableValue: 387,
      amount: 490
    },
    totals: {
      totalAmount: { x: 490, y: 471, size: 8.5 },
      igst: { x: 490, y: 423, size: 8.5 },
      sgst: { x: 490, y: 404, size: 8.5 },
      totalTaxes: { x: 490, y: 381, size: 8.5 },
      otherCharges: { x: 490, y: 366, size: 8.5 },
      roundOff: { x: 490, y: 349, size: 8.5 },
      totalInFigure: { x: 490, y: 333, size: 9 },
      totalInWords: { x: 195, y: 318, maxWidth: 370, size: 8.5 }
    },
    signatures: {
      customer: { x: 48, y: 186, width: 110, height: 28 },
      authorised: { x: 425, y: 186, width: 110, height: 28 }
    }
  },
  page2: {
    applicant: {
      name: { x: 105, y: 702, maxWidth: 430, size: 9 },
      address: { x: 115, y: 683, maxWidth: 420, size: 8.5 },
      panNo: { x: 162, y: 664, maxWidth: 200, size: 9 },
      passportNo: { x: 132, y: 645, maxWidth: 150, size: 9 },
      placeOfIssue: { x: 382, y: 645, maxWidth: 155, size: 9 },
      dateOfIssue: { x: 132, y: 626, maxWidth: 150, size: 9 },
      expiryDate: { x: 382, y: 626, maxWidth: 155, size: 9 },
      nationality: { x: 132, y: 607, maxWidth: 150, size: 9 },
      residentialStatus: { x: 405, y: 607, maxWidth: 135, size: 9 },
      email: { x: 132, y: 588, maxWidth: 155, size: 8.5 },
      mobile: { x: 382, y: 588, maxWidth: 155, size: 9 },
      countryOfVisit: { x: 145, y: 569, maxWidth: 145, size: 9 },
      durationDays: { x: 420, y: 569, maxWidth: 120, size: 9 },
      airlineTicketNo: { x: 155, y: 550, maxWidth: 135, size: 9 },
      dateOfTravel: { x: 392, y: 550, maxWidth: 145, size: 9 },
      remitterName: { x: 150, y: 531, maxWidth: 140, size: 9 },
      relationship: { x: 382, y: 531, maxWidth: 155, size: 9 }
    },
    remittance: {
      fundTransferred: { x: 255, y: 481, maxWidth: 280, size: 9 },
      beneficiaryName: { x: 162, y: 461, maxWidth: 375, size: 9 },
      beneficiaryAddress: { x: 172, y: 442, maxWidth: 365, size: 8.5 },
      bankName: { x: 155, y: 424, maxWidth: 380, size: 9 },
      bankAddress: { x: 198, y: 404, maxWidth: 340, size: 8.5 },
      accountIbanNo: { x: 158, y: 385, maxWidth: 150, size: 9 },
      swiftOrSort: { x: 388, y: 385, maxWidth: 150, size: 9 },
      transitCode: { x: 138, y: 367, maxWidth: 150, size: 9 },
      bsbCode: { x: 382, y: 367, maxWidth: 155, size: 9 }
    },
    lrsRow: {
      siNo: { x: 52, y: 312, size: 9 },
      underLrs: { x: 130, y: 312, size: 9 },
      purposeCode: { x: 335, y: 312, size: 9 },
      description: { x: 445, y: 312, maxWidth: 105, size: 8.5 }
    },
    declarationDate: { x: 75, y: 211, size: 9 },
    signature: { x: 425, y: 218, width: 110, height: 28 }
  },
  page3: {
    currencyNotes: { x: 135, y: 263, maxWidth: 390, size: 9 },
    travelCard: { x: 120, y: 246, maxWidth: 405, size: 9 },
    checkboxes: {
      leisureTravel: { x: 38, y: 210 },
      higherStudies: { x: 38, y: 197 },
      employment: { x: 38, y: 183 },
      emigration: { x: 38, y: 170 },
      medicalTreatment: { x: 38, y: 156 },
      filmShooting: { x: 300, y: 210 },
      crewWages: { x: 300, y: 197 },
      others: { x: 300, y: 183 }
    },
    othersSpecify: { x: 385, y: 183, maxWidth: 160, size: 8.5 },
    hospitalNameAddress: { x: 50, y: 118, maxWidth: 495, size: 8.5 }
  },
  page4: {
    paymentDetails: {
      cash: { x: 88, y: 364, maxWidth: 190, size: 9 },
      remitterPan: { x: 395, y: 364, maxWidth: 150, size: 9 },
      chequeDdNo: { x: 128, y: 343, maxWidth: 155, size: 9 },
      bankNameBranch: { x: 405, y: 343, maxWidth: 140, size: 8.5 },
      dated: { x: 82, y: 322, maxWidth: 160, size: 9 },
      drawnOn: { x: 358, y: 322, maxWidth: 180, size: 9 },
      cardNo: { x: 150, y: 301, maxWidth: 145, size: 9 },
      cardHolderName: { x: 405, y: 301, maxWidth: 140, size: 9 },
      bankTransferFrom: { x: 195, y: 280, maxWidth: 340, size: 9 }
    },
    declarationDate: { x: 75, y: 247, size: 9 },
    customerSignature: { x: 425, y: 252, width: 110, height: 28 },
    ffmcOfficial: { x: 255, y: 151, maxWidth: 280, size: 9 },
    ffmcDate: { x: 75, y: 112, size: 9 },
    ffmcPlace: { x: 260, y: 112, size: 9 },
    ffmcSignature: { x: 425, y: 118, width: 110, height: 28 }
  }
};
