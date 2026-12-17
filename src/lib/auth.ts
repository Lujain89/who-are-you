import { supabase } from "./supabase";

export async function signInAnonymously() {
  // التحقق إذا كان اللاعب مسجل دخول مسبقًا
  const { data: sessionData } = await supabase.auth.getSession();

  if (sessionData.session) {
    return sessionData.session.user;
  }

  // إنشاء هوية مجهولة للاعب
  const { data, error } = await supabase.auth.signInAnonymously();

  if (error) {
    throw error;
  }

  return data.user;
}