// Calibrated A4 (595.28 x 841.89 pt) coordinate configuration for all 4 pages
export const A4_WIDTH = 595.28;
export const A4_HEIGHT = 841.89;

export const PDF_COORDINATES = {
  page1: {
    company: {
      gstinNo: { x: 145, y: 742, maxWidth: 155, size: 8.5 },
      sacCode: { x: 145, y: 730, maxWidth: 155, size: 8.5 },
      stateCode: { x: 145, y: 718, maxWidth: 155, size: 8.5 },
      companyName: { x: 145, y: 706, maxWidth: 155, size: 8.5 },
      contactNo: { x: 145, y: 690, maxWidth: 155, size: 8.5 },
      address: { x: 145, y: 672, maxWidth: 155, size: 8 },
      emailId: { x: 145, y: 644, maxWidth: 155, size: 8.5 },
      invoiceNo: { x: 145, y: 632, maxWidth: 155, size: 8.5 },
      dateOfInvoice: { x: 145, y: 620, maxWidth: 155, size: 8.5 },
      manualBillRef: { x: 145, y: 608, maxWidth: 155, size: 8.5 },
      panNo: { x: 145, y: 596, maxWidth: 155, size: 8.5 },
      placeOfSupply: { x: 145, y: 584, maxWidth: 155, size: 8.5 },
      descriptionOfService: { x: 145, y: 572, maxWidth: 155, size: 8.5 },
      rbiLicenseNo: { x: 145, y: 560, maxWidth: 155, size: 8.5 },
      gstRefNo: { x: 145, y: 548, maxWidth: 155, size: 8.5 }
    },
    customer: {
      partyName: { x: 405, y: 730, maxWidth: 165, size: 8.5 },
      paxName: { x: 405, y: 718, maxWidth: 165, size: 8.5 },
      panNo: { x: 405, y: 706, maxWidth: 165, size: 8.5 },
      address: { x: 405, y: 690, maxWidth: 165, size: 8 },
      stateCode: { x: 405, y: 658, maxWidth: 165, size: 8.5 },
      gstinUin: { x: 405, y: 646, maxWidth: 165, size: 8.5 },
      contactNo: { x: 405, y: 634, maxWidth: 165, size: 8.5 },
      nationality: { x: 405, y: 622, maxWidth: 165, size: 8.5 },
      passportNo: { x: 405, y: 610, maxWidth: 165, size: 8.5 },
      countryToVisit: { x: 405, y: 592, maxWidth: 165, size: 8.5 },
      purposeOfVisit: { x: 405, y: 580, maxWidth: 165, size: 8.5 },
      paidByName: { x: 405, y: 568, maxWidth: 165, size: 8.5 },
      paidByPan: { x: 405, y: 552, maxWidth: 165, size: 8.5 }
    },
    itemRowY: 486,
    itemCols: {
      srNo: 28,
      currency: 72,
      si: 152,
      peAmount: 192,
      rate: 270,
      per: 325,
      taxableValue: 382,
      amount: 495
    },
    totals: {
      totalAmount: { x: 495, y: 468, size: 8.5 },
      igst: { x: 495, y: 422, size: 8.5 },
      sgst: { x: 495, y: 408, size: 8.5 },
      totalTaxes: { x: 495, y: 392, size: 8.5 },
      otherCharges: { x: 495, y: 376, size: 8.5 },
      roundOff: { x: 495, y: 360, size: 8.5 },
      totalInFigure: { x: 495, y: 344, size: 9 },
      totalInWords: { x: 185, y: 326, maxWidth: 380, size: 8.5 }
    },
    signatures: {
      customer: { x: 45, y: 175, width: 110, height: 32 },
      authorised: { x: 430, y: 175, width: 110, height: 32 }
    }
  },
  page2: {
    applicant: {
      name: { x: 135, y: 690, maxWidth: 410, size: 9 },
      address: { x: 135, y: 668, maxWidth: 410, size: 8.5 },
      panNo: { x: 175, y: 644, maxWidth: 200, size: 9 },
      passportNo: { x: 145, y: 620, maxWidth: 140, size: 9 },
      placeOfIssue: { x: 395, y: 620, maxWidth: 150, size: 9 },
      dateOfIssue: { x: 145, y: 598, maxWidth: 140, size: 9 },
      expiryDate: { x: 395, y: 598, maxWidth: 150, size: 9 },
      nationality: { x: 145, y: 576, maxWidth: 140, size: 9 },
      residentialStatus: { x: 415, y: 576, maxWidth: 130, size: 9 },
      email: { x: 145, y: 554, maxWidth: 150, size: 8.5 },
      mobile: { x: 395, y: 554, maxWidth: 150, size: 9 },
      countryOfVisit: { x: 155, y: 532, maxWidth: 140, size: 9 },
      durationDays: { x: 425, y: 532, maxWidth: 120, size: 9 },
      airlineTicketNo: { x: 165, y: 510, maxWidth: 130, size: 9 },
      dateOfTravel: { x: 405, y: 510, maxWidth: 140, size: 9 },
      remitterName: { x: 160, y: 488, maxWidth: 140, size: 9 },
      relationship: { x: 395, y: 488, maxWidth: 150, size: 9 }
    },
    remittance: {
      fundTransferred: { x: 255, y: 415, maxWidth: 290, size: 9 },
      beneficiaryName: { x: 175, y: 392, maxWidth: 370, size: 9 },
      beneficiaryAddress: { x: 185, y: 370, maxWidth: 360, size: 8.5 },
      bankName: { x: 165, y: 348, maxWidth: 380, size: 9 },
      bankAddress: { x: 205, y: 326, maxWidth: 340, size: 8.5 },
      accountIbanNo: { x: 170, y: 304, maxWidth: 150, size: 9 },
      swiftOrSort: { x: 400, y: 304, maxWidth: 145, size: 9 },
      transitCode: { x: 150, y: 282, maxWidth: 150, size: 9 },
      bsbCode: { x: 395, y: 282, maxWidth: 150, size: 9 }
    },
    lrsRow: {
      siNo: { x: 45, y: 215, size: 9 },
      underLrs: { x: 125, y: 215, size: 9 },
      purposeCode: { x: 345, y: 215, size: 9 },
      description: { x: 455, y: 215, maxWidth: 100, size: 8.5 }
    },
    declarationDate: { x: 80, y: 92, size: 9 },
    signature: { x: 430, y: 80, width: 110, height: 32 }
  },
  page3: {
    currencyNotes: { x: 140, y: 295, maxWidth: 380, size: 9 },
    travelCard: { x: 140, y: 270, maxWidth: 380, size: 9 },
    checkboxes: {
      leisureTravel: { x: 43, y: 222 },
      higherStudies: { x: 43, y: 206 },
      employment: { x: 43, y: 190 },
      emigration: { x: 43, y: 174 },
      medicalTreatment: { x: 43, y: 158 },
      filmShooting: { x: 308, y: 222 },
      crewWages: { x: 308, y: 206 },
      others: { x: 308, y: 190 }
    },
    othersSpecify: { x: 385, y: 190, maxWidth: 160, size: 8.5 },
    hospitalNameAddress: { x: 45, y: 122, maxWidth: 495, size: 8.5 }
  },
  page4: {
    paymentDetails: {
      cash: { x: 95, y: 358, maxWidth: 180, size: 9 },
      remitterPan: { x: 395, y: 358, maxWidth: 150, size: 9 },
      chequeDdNo: { x: 130, y: 334, maxWidth: 150, size: 9 },
      bankNameBranch: { x: 405, y: 334, maxWidth: 140, size: 8.5 },
      dated: { x: 95, y: 310, maxWidth: 150, size: 9 },
      drawnOn: { x: 365, y: 310, maxWidth: 180, size: 9 },
      cardNo: { x: 155, y: 286, maxWidth: 140, size: 9 },
      cardHolderName: { x: 405, y: 286, maxWidth: 140, size: 9 },
      bankTransferFrom: { x: 200, y: 262, maxWidth: 340, size: 9 }
    },
    declarationDate: { x: 80, y: 205, size: 9 },
    customerSignature: { x: 430, y: 195, width: 110, height: 30 },
    ffmcOfficial: { x: 255, y: 120, maxWidth: 280, size: 9 },
    ffmcDate: { x: 80, y: 78, size: 9 },
    ffmcPlace: { x: 260, y: 78, size: 9 },
    ffmcSignature: { x: 430, y: 68, width: 110, height: 30 }
  }
};
