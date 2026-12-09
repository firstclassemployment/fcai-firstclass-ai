import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { COOKIE } from "@/lib/auth";
export default function Home() {
  redirect(cookies().get(COOKIE)?.value ? "/dashboard" : "/login");
}
