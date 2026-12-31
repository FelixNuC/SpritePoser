import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Editor from "@/components/Editor";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";

export default async function EditorPage() {
  const session = await verifyToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) redirect("/login");
  return <Editor username={session.username} />;
}
