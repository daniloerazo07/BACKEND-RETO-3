import * as admin from '../services/admin.js';
import { roleList } from '../models/admin.js';
import * as tables from '../factories/tables.js';
import { paginate } from '../utils/http.js';
import { addProvince, updateShippingRate } from '../services/destinations.js';
import { addOccasion } from '../services/options.js';
import { getBusinessSettings, updateBusinessSettings } from '../services/business-config.js';

export const listRoles = async (_req, res) => res.json({ data: await roleList() });
export const listUsers = async (req, res) => res.json(await admin.users(paginate(req.query), req.query.q));
export const createUser = async (req, res) => res.status(201).json({ data: await admin.create(req.input) });
export const state = async (req, res) => res.json({ data: await admin.state(req.params.id, req.input.estado) });
export const roles = async (req, res) => res.json({ data: await admin.roles(req.params.id, req.input.roles) });
export const listTables = (_req, res) => res.json({ data: tables.tables() });
export const meta = (req, res) => res.json({ data: tables.metadata(req.params.tabla) });
export const table = async (req, res) => res.json(await tables.list(req.params.tabla, req.query, paginate(req.query)));
export const row = async (req, res) => res.json({ data: await tables.row(req.params.tabla, req.params.id) });
export const createProvince = async (req, res) => res.status(201).json({ data: await addProvince(req.input.provincia) });
export const saveShippingRate = async (req, res) => res.json({ data: await updateShippingRate(req.input) });
export const createOccasion = async (req, res) => res.status(201).json({ data: await addOccasion(req.input) });
export const businessSettings = async (_req, res) => res.json({ data: await getBusinessSettings() });
export const updateBusinessSettingsController = async (req, res) =>
  res.json({ data: await updateBusinessSettings(req.input) });
