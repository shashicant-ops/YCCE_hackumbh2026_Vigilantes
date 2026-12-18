import { NextResponse } from "next/server";
import { getSupabaseClient } from "@/lib/supabase";

export async function GET() {
  const supabase = getSupabaseClient();
  let supabaseConnected = false;
  let departmentCount = 0;

  if (supabase) {
    try {
      const { data, error } = await supabase.from("ycce_departments").select("id");
      if (!error && data) {
        supabaseConnected = true;
        departmentCount = data.length;
      }
    } catch {
      supabaseConnected = false;
    }
  }

  return NextResponse.json({
    supabase: {
      configured: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      connected: supabaseConnected,
      projectUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? null,
      departmentCount,
    },
    sarvam: {
      configured: Boolean(process.env.SARVAM_API_KEY),
    },
  });
}
