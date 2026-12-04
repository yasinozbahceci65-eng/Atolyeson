import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BUCKET_ID = "consult-photos";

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

// The bucket was originally created via raw SQL, which the Storage service does
// not recognize. Creating/confirming it through the Storage API's own endpoint
// registers it with the service.
async function ensureBucket(): Promise<void> {
  const authHeaders = {
    "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
    "apikey": SERVICE_ROLE_KEY,
  };
  const check = await fetch(`${SUPABASE_URL}/storage/v1/bucket/${BUCKET_ID}`, {
    headers: authHeaders,
  });
  if (check.ok) return;
  await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: BUCKET_ID,
      name: BUCKET_ID,
      public: true,
      file_size_limit: 8 * 1024 * 1024,
      allowed_mime_types: ["image/jpeg", "image/png", "image/webp"],
    }),
  });
}

async function saveToTable(contentType: string, rawBody: ArrayBuffer): Promise<string | null> {
  const insert = await fetch(`${SUPABASE_URL}/rest/v1/consult_photos`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
      "apikey": SERVICE_ROLE_KEY,
      "Content-Type": "application/json",
      "Prefer": "return=representation",
    },
    body: JSON.stringify({
      photo_data: toBase64(new Uint8Array(rawBody)),
      content_type: contentType,
    }),
  });
  if (!insert.ok) return null;
  const rows = await insert.json().catch(() => null);
  const id = rows?.[0]?.id;
  return id ? `${SUPABASE_URL}/functions/v1/consult-upload?id=${id}` : null;
}

async function serveFromTable(id: string): Promise<Response> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  if (!isUuid) return json(400, { error: "Gecersiz id" });
  const rowRes = await fetch(
    `${SUPABASE_URL}/rest/v1/consult_photos?id=eq.${id}&select=photo_data,content_type`,
    { headers: { "Authorization": `Bearer ${SERVICE_ROLE_KEY}`, "apikey": SERVICE_ROLE_KEY } },
  );
  if (!rowRes.ok) return json(404, { error: "Bulunamadi" });
  const rows = await rowRes.json().catch(() => null);
  const row = rows?.[0];
  if (!row?.photo_data) return json(404, { error: "Bulunamadi" });
  const bytes = Uint8Array.from(atob(row.photo_data), (c) => c.charCodeAt(0));
  return new Response(bytes, {
    headers: {
      ...corsHeaders,
      "Content-Type": row.content_type || "image/jpeg",
      "Cache-Control": "public, max-age=3600",
    },
  });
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
      return await serveFromTable(id);
    }

    if (req.method !== "POST") {
      return json(405, { error: "Metod desteklenmiyor" });
    }

    const contentType = (req.headers.get("Content-Type") ?? "image/jpeg").split(";")[0].trim();
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) {
      return json(400, { error: "Desteklenmeyen dosya tipi" });
    }

    const rawBody = await req.arrayBuffer();
    if (rawBody.byteLength === 0) return json(400, { error: "Bos dosya" });
    if (rawBody.byteLength > 8 * 1024 * 1024) {
      return json(400, { error: "Dosya cok buyuk (maks 8MB)" });
    }

    await ensureBucket();

    const extension = contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : "jpg";
    const objectPath = `consult/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.${extension}`;

    const uploadResponse = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${BUCKET_ID}/${objectPath}`,
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${SERVICE_ROLE_KEY}`,
          "apikey": SERVICE_ROLE_KEY,
          "Content-Type": contentType,
          "x-upsert": "false",
        },
        body: rawBody,
      },
    );

    if (uploadResponse.ok) {
      return json(200, {
        success: true,
        url: `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_ID}/${objectPath}`,
      });
    }

    // Storage service still refuses the SQL-created bucket: persist to the
    // consult_photos table and serve it back through this function instead.
    const tableUrl = await saveToTable(contentType, rawBody);
    if (tableUrl) {
      return json(200, { success: true, url: tableUrl });
    }

    const errText = await uploadResponse.text().catch(() => "");
    return json(502, { error: `Yukleme basarisiz: ${uploadResponse.status}`, detail: errText.slice(0, 300) });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json(500, { error: message });
  }
});
