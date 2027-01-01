import { invoke } from "@tauri-apps/api/core";
import type { AssetRepository } from "../../domain/repositories";
import { getDatabase } from "./sqlite";

/** File assets are stored under the app data directory, outside SQLite. */
export class TauriAssetRepository implements AssetRepository {
  async put(
    requirementId: string,
    versionId: string,
    relativePath: string,
    contents: Uint8Array,
  ): Promise<{ relativePath: string; sizeBytes: number; sha256: string }> {
    await getDatabase();
    const [storedPath, sizeBytes, sha256] = await invoke<[string, number, string]>("write_asset", {
      input: {
        requirementId,
        versionId,
        relativePath,
        contents: Array.from(contents),
      },
    });
    return { relativePath: storedPath, sizeBytes, sha256 };
  }

  async read(relativePath: string): Promise<Uint8Array> {
    await getDatabase();
    const bytes = await invoke<number[]>("read_asset", { relativePath });
    return new Uint8Array(bytes);
  }

  async removeTemporaryAssets(): Promise<void> {
    await getDatabase();
    await invoke<number>("cleanup_temporary_assets");
  }
}

export const tauriAssetRepository = new TauriAssetRepository();
