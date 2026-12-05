import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { Client } from "npm:pg@8.13.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const DB_URL = Deno.env.get("SUPABASE_DB_URL") ?? "";
// Fresh bucket name: never inserted via SQL, so the Storage service registers
// it cleanly when created through its own API endpoint.
const BUCKET_ID = "consult-photos2";
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function withDb<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({
    connectionString: DB_URL,
    ssl: DB_URL.includes("localhost") || DB_URL.includes("127.0.0.1")
      ? false
      : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("db_timeout")), ms);
  });
  try {
    return await Promise.race([p, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const authHeaders = () => ({
  "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
  "apikey": SERVICE_ROLE_KEY,
});

async function createBucket(): Promise<void> {
  await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({
      id: BUCKET_ID,
      name: BUCKET_ID,
      public: true,
      file_size_limit: 8 * 1024 * 1024,
      allowed_mime_types: ALLOWED_TYPES,
    }),
  });
}

async function uploadToStorage(rawBody: ArrayBuffer, contentType: string): Promise<string | null> {
  const extension = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
  const objectPath = `consult/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
  const doUpload = () =>
    fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET_ID}/${objectPath}`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
        "apikey": SERVICE_ROLE_KEY,
        "Content-Type": contentType,
        "x-upsert": "false",
      },
      body: rawBody,
    });

  await createBucket();
  let response = await doUpload();
  if (!response.ok) {
    await createBucket();
    response = await doUpload();
  }
  if (!response.ok) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_ID}/${objectPath}`;
}

async function saveToDb(contentType: string, rawBody: ArrayBuffer): Promise<string | null> {
  if (!DB_URL) return null;
  try {
    const id = await withTimeout(
      withDb(async (client) => {
        const result = await client.query<{ id: string }>(
          "INSERT INTO public.consult_photos (photo_data, content_type) VALUES ($1, $2) RETURNING id::text AS id",
          [toBase64(new Uint8Array(rawBody)), contentType],
        );
        return result.rows[0]?.id ?? null;
      }),
      8000,
    );
    return id ? `${SUPABASE_URL}/functions/v1/consult-upload?id=${id}` : null;
  } catch {
    return null;
  }
}

async function serveFromDb(id: string): Promise<Response> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return json(400, { error: "Gecersiz id" });
  }
  if (!DB_URL) return json(503, { error: "Sunucu yapilandirmasi eksik" });
  try {
    const row = await withTimeout(
      withDb(async (client) => {
        const result = await client.query<{ photo_data: string; content_type: string }>(
          "SELECT photo_data, content_type FROM public.consult_photos WHERE id = $1",
          [id],
        );
        return result.rows[0] ?? null;
      }),
      8000,
    );
    if (!row?.photo_data) return json(404, { error: "Bulunamadi" });
    const bytes = Uint8Array.from(atob(row.photo_data), (c) => c.charCodeAt(0));
    return new Response(bytes, {
      headers: {
        ...corsHeaders,
        "Content-Type": row.content_type || "image/jpeg",
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch {
    return json(500, { error: "Veritabani hatasi" });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
      return json(503, { error: "Sunucu yapilandirmasi eksik" });
    }

    const url = new URL(req.url);

    if (req.method === "GET") {
      const id = url.searchParams.get("id");
      if (!id) return json(400, { error: "id gerekli" });
      return await serveFromDb(id);
    }

    if (req.method !== "POST") {
      return json(405, { error: "Metod desteklenmiyor" });
    }

    const contentType = (req.headers.get("Content-Type") ?? "image/jpeg").split(";")[0].trim();
    if (!ALLOWED_TYPES.includes(contentType)) {
      return json(400, { error: "Desteklenmeyen dosya tipi" });
    }

    const rawBody = await req.arrayBuffer();
    if (rawBody.byteLength === 0) return json(400, { error: "Bos dosya" });
    if (rawBody.byteLength > 8 * 1024 * 1024) {
      return json(400, { error: "Dosya cok buyuk (maks 8MB)" });
    }

    const storageUrl = await uploadToStorage(rawBody, contentType);
    if (storageUrl) {
      return json(200, { success: true, url: storageUrl });
    }

    const dbUrl = await saveToDb(contentType, rawBody);
    if (dbUrl) {
      return json(200, { success: true, url: dbUrl });
    }

    return json(502, { error: "Yukleme basarisiz" });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json(500, { error: message });
  }
});
