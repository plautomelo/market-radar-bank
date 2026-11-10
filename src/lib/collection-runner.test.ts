import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), cg: vi.fn(), dl: vi.fn(), gh: vi.fn(), update: vi.fn(), eq: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: () => ({ update: mocks.update }) },
}));
vi.mock("./collectors.functions", () => ({ collectCoinGecko: mocks.cg, collectDefiLlama: mocks.dl, collectGitHub: mocks.gh }));
import { runCollection } from "./collection-runner.server";

describe("trava de execução", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.update.mockReturnValue({ eq: mocks.eq });
    mocks.eq.mockResolvedValue({ error: null });
  });
  it("não chama a API quando outra coleta detém a trava", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect((await runCollection("coingecko", 100)).status).toBe("skipped");
    expect(mocks.cg).not.toHaveBeenCalled();
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });
  it("libera somente a própria trava depois do sucesso", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "run-1", error: null }).mockResolvedValue({ error: null });
    mocks.dl.mockResolvedValue({ status: "success", found: 100 });
    expect((await runCollection("defillama", 100)).status).toBe("success");
    expect(mocks.rpc).toHaveBeenLastCalledWith("end_collection", { p_provider: "defillama", p_run: "run-1" });
  });
  it("registra falha e libera a trava quando a coleta lança erro", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "run-2", error: null }).mockResolvedValue({ error: null });
    mocks.gh.mockRejectedValue(new Error("Falha de rede"));
    await expect(runCollection("github", 25)).rejects.toThrow("Falha de rede");
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ execution_status: "error", error_summary_safe: "Falha de rede" }));
    expect(mocks.rpc).toHaveBeenLastCalledWith("end_collection", { p_provider: "github", p_run: "run-2" });
  });
  it("falha fechada se não consegue adquirir a trava", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Indisponível" } });
    await expect(runCollection("github", 25)).rejects.toThrow("Falha na trava");
    expect(mocks.gh).not.toHaveBeenCalled();
  });
});