import { paging, pageMeta } from '../utils/paging.js';
import CorporateParty, { PARTY_TYPES } from '../models/CorporateParty.js';
import { AppError } from '../utils/AppError.js';
import { logAudit } from '../services/auditService.js';
import { isValidPan } from '../services/forexCalc.js';

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/;
const FIELDS = [
  'partyCode', 'partyName', 'partyType', 'panNumber', 'gstinUin', 'stateCode', 'state', 'address', 'city',
  'pinCode', 'contactPerson', 'contactNo', 'email', 'rbiLicenseNo', 'bankName', 'bankAccountNo', 'ifsc', 'branchName', 'swiftCode', 'adCode', 'remarks', 'isActive'
];
const pick = (body) => Object.fromEntries(FIELDS.filter((k) => body[k] !== undefined).map((k) => [k, typeof body[k] === 'string' ? body[k].trim() : body[k]]));

const problem = (p) => {
  if (p.partyName !== undefined && !p.partyName) return 'Enter the party name';
  if (p.address !== undefined && !p.address) return 'Enter the party address';
  if (p.partyType && !PARTY_TYPES.includes(p.partyType)) return 'Unknown party type';
  if (p.panNumber) {
    p.panNumber = p.panNumber.toUpperCase();
    if (!isValidPan(p.panNumber)) return 'PAN must look like ABCDE1234F';
  }
  if (p.gstinUin) {
    p.gstinUin = p.gstinUin.toUpperCase();
    if (!GSTIN_RE.test(p.gstinUin)) return 'GSTIN must be 15 characters, e.g. 19AAKCR0064L1ZI';
    // The GSTIN carries the state code and PAN: fill them in when left blank, flag a mismatch.
    if (!p.stateCode) p.stateCode = p.gstinUin.slice(0, 2);
    if (!p.panNumber) p.panNumber = p.gstinUin.slice(2, 12);
    else if (p.panNumber !== p.gstinUin.slice(2, 12)) return 'The PAN does not match the PAN inside the GSTIN';
  }
  if (p.pinCode && !/^[1-9][0-9]{5}$/.test(p.pinCode)) return 'Enter a 6-digit PIN code';
  if (p.contactNo && !/^[0-9]{10}$/.test(p.contactNo.replace(/[\s-]/g, ''))) return 'Contact no. must be exactly 10 digits';
  if (p.ifsc) {
    p.ifsc = p.ifsc.toUpperCase();
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(p.ifsc)) return 'IFSC must be 11 characters, e.g. HDFC0000060';
  }
  if (p.swiftCode) {
    p.swiftCode = p.swiftCode.toUpperCase();
    if (!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(p.swiftCode)) return 'SWIFT / BIC must be 8 or 11 characters, e.g. HDFCINBB';
  }
  return null;
};

// Next free code like P0001, used when the user leaves the code blank.
const nextPartyCode = async () => {
  const last = await CorporateParty.find({ partyCode: /^P\d{4,}$/ }).sort({ partyCode: -1 }).limit(1);
  const n = last.length ? Number(last[0].partyCode.slice(1)) + 1 : 1;
  return `P${String(n).padStart(4, '0')}`;
};

export const listParties = async (req, res, next) => {
  try {
    const { q = '', active = '' } = req.query;
    const filter = {};
    if (active === 'true') filter.isActive = true;
    if (q.trim()) {
      const rx = new RegExp(q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ partyName: rx }, { partyCode: rx }, { panNumber: rx }, { gstinUin: rx }, { city: rx }, { ifsc: rx }, { branchName: rx }];
    }
    // With ?page the list comes one page at a time (Banks & Parties screen); pickers still get them all.
    if (req.query.page) {
      const pg = paging(req.query, 10);
      const [items, total] = await Promise.all([
        CorporateParty.find(filter).sort({ partyName: 1, _id: 1 }).skip(pg.skip).limit(pg.limit),
        CorporateParty.countDocuments(filter)
      ]);
      return res.json({ success: true, items, ...pageMeta(total, pg) });
    }
    const items = await CorporateParty.find(filter).sort({ partyName: 1 }).limit(500);
    res.json({ success: true, items });
  } catch (err) {
    next(err);
  }
};

export const getParty = async (req, res, next) => {
  try {
    const party = await CorporateParty.findById(req.params.id);
    if (!party) return next(new AppError('Party not found', 404));
    res.json({ success: true, party });
  } catch (err) {
    next(err);
  }
};

export const createParty = async (req, res, next) => {
  try {
    const payload = pick(req.body);
    const bad = problem({ partyName: '', address: '', ...payload });
    if (bad) return next(new AppError(bad, 400));
    problem(payload); // normalise PAN / state code from the GSTIN
    if (!payload.partyCode) payload.partyCode = await nextPartyCode();
    if (await CorporateParty.exists({ partyCode: payload.partyCode.toUpperCase() })) {
      return next(new AppError(`Party code ${payload.partyCode.toUpperCase()} is already used`, 409));
    }
    const party = await CorporateParty.create({ ...payload, createdBy: req.user._id, updatedBy: req.user._id });
    await logAudit({ user: req.user, action: 'CREATE_CORPORATE_PARTY', resourceType: 'CorporateParty', resourceId: party._id, details: { partyCode: party.partyCode }, req });
    res.status(201).json({ success: true, party });
  } catch (err) {
    next(err);
  }
};

export const updateParty = async (req, res, next) => {
  try {
    const party = await CorporateParty.findById(req.params.id);
    if (!party) return next(new AppError('Party not found', 404));
    const payload = pick(req.body);
    delete payload.partyCode; // the code is printed on old bills; keep it fixed
    const bad = problem(payload);
    if (bad) return next(new AppError(bad, 400));
    Object.assign(party, payload, { updatedBy: req.user._id });
    await party.save();
    await logAudit({ user: req.user, action: 'UPDATE_CORPORATE_PARTY', resourceType: 'CorporateParty', resourceId: party._id, req });
    res.json({ success: true, party });
  } catch (err) {
    next(err);
  }
};
