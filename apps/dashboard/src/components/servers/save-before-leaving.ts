import { toast } from "@/components/ui/toast";

import { saveDirtySettings, type SaveScope } from "./settings-dirty-store";

/** Saves before a tab or page change. Returns false, with the reason shown, when the user should stay. */
export async function saveBeforeLeaving(scope: SaveScope): Promise<boolean> {
  const { saved, reason } = await saveDirtySettings(scope);
  if (reason) toast.warning("아직 저장할 수 없어요.", reason);
  return saved;
}
