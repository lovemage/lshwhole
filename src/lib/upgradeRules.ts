import "server-only";
import { pool } from "@/lib/db";

export const RETAIL_MIN_BALANCE = 1500;
export const WHOLESALE_MIN_BALANCE = 5000;
const DEFAULT_AGENCY_FEE = 6000;

/** 批發升級代理費：以後台設定為準，留空時為 6,000 元。 */
export async function getAgencyFee(): Promise<number> {
  const { rows } = await pool().query("SELECT wholesale_agent_fee_twd AS fee FROM settings_business_info WHERE id = TRUE");
  return rows[0]?.fee ?? DEFAULT_AGENCY_FEE;
}
