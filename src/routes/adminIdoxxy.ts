import { Router, type Request, type Response } from "express";
import { z } from "zod";

import { resolveShopClient } from "../middleware/resolveShopClient";
import { requireShopSession, requireCsrf } from "../middleware/shopSession";
import { settingsRepository } from "../repositories/settingsRepository";
import { IdoxxyService } from "../services/idoxxyService";

const idoxxyService = new IdoxxyService();
export const adminIdoxxyRouter = Router();

// Every route on this router touches per-shop data - require a verified shop
// session for all of it. req.shopId is populated by requireShopSession from
// the session (or, for an authenticated operator, from an explicit ?shopId=
// they supplied).
adminIdoxxyRouter.use(requireShopSession);

const firstParam = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const credentialsSchema = z.object({
  apiKey: z.string().min(1),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  baseUrl: z.string().url(),
});

const defaultGroupsSchema = z.object({
  registration: z.array(z.string().uuid()).default([]),
  order: z.array(z.string().uuid()).default([]),
});

const mappingConditionSchema = z.object({
  field: z.string().min(1),
  operator: z.enum(["equals", "not_equals", "includes"]),
  value: z.string(),
});

const mappingSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1),
  event: z.string().min(1),
  priority: z.number().int().min(0).default(0),
  enabled: z.boolean().default(true),
  targetGroupIds: z.array(z.string().uuid()),
  documentId: z.string().uuid().optional(),
  conditions: z.array(mappingConditionSchema).default([]),
});

adminIdoxxyRouter.get("/settings/test-connection", async (req: Request, res: Response) => {
  const shopId = req.shopId!;

  try {
    const result = await idoxxyService.healthCheck(shopId);
    res.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Nieznany błąd integracji";
    res.status(500).json({ ok: false, error: message });
  }
});

adminIdoxxyRouter.get("/settings/config", (req: Request, res: Response) => {
  res.json(settingsRepository.getSnapshot(req.shopId!));
});

adminIdoxxyRouter.put("/settings/credentials", requireCsrf, (req: Request, res: Response) => {
  const shopId = req.shopId!;

  const parsed = credentialsSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ ok: false, errors: parsed.error.issues });
  }

  settingsRepository.saveCredentials(shopId, parsed.data);
  return res.json({ ok: true });
});

adminIdoxxyRouter.put("/settings/default-groups", requireCsrf, (req: Request, res: Response) => {
  const shopId = req.shopId!;

  const parsed = defaultGroupsSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ ok: false, errors: parsed.error.issues });
  }

  settingsRepository.updateDefaultGroups(shopId, parsed.data);
  return res.json({ ok: true });
});

adminIdoxxyRouter.post("/settings/mappings", requireCsrf, (req: Request, res: Response) => {
  const shopId = req.shopId!;

  const parsed = mappingSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ ok: false, errors: parsed.error.issues });
  }

  const { id, documentId, ...rest } = parsed.data;
  try {
    const mapping = settingsRepository.upsertMapping(shopId, {
      ...rest,
      id: id || undefined,
      documentId: documentId || undefined,
    });
    return res.json({ ok: true, mapping });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Nie udało się zapisać mapowania.";
    return res.status(400).json({ ok: false, error: message });
  }
});

adminIdoxxyRouter.delete("/settings/mappings/:id", requireCsrf, (req: Request, res: Response) => {
  const shopId = req.shopId!;

  const id = firstParam(req.params.id);

  if (!id) {
    return res.status(400).json({ ok: false, error: "Brak identyfikatora mapowania" });
  }

  const removed = settingsRepository.removeMapping(shopId, id);
  if (!removed) {
    return res.status(404).json({ ok: false, error: "Nie znaleziono mapowania dla tego sklepu." });
  }
  return res.json({ ok: true });
});

adminIdoxxyRouter.get("/settings/groups", async (req: Request, res: Response) => {
  try {
    const client = resolveShopClient(req);
    const items = await client.listGroups();
    return res.json({ items });
  } catch (error) {
    const statusCode = (error as { statusCode?: number })?.statusCode;
    const message =
      error instanceof Error ? error.message : "Nieznany błąd integracji";
    return res.status(statusCode || 500).json({ ok: false, error: message });
  }
});

adminIdoxxyRouter.get("/settings/documents", async (req: Request, res: Response) => {
  try {
    const client = resolveShopClient(req);
    const response = await client.listDocuments();
    const items = Array.isArray(response)
      ? response
      : (response as { content?: unknown[] })?.content || [];
    return res.json({ items });
  } catch (error) {
    const statusCode = (error as { statusCode?: number })?.statusCode;
    const message =
      error instanceof Error ? error.message : "Nieznany błąd integracji";
    return res.status(statusCode || 500).json({ ok: false, error: message });
  }
});
