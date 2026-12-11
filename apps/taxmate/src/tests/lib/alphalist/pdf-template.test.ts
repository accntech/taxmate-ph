import { afterEach, expect, it, vi } from "vitest";
import { certificateTemplate } from "#lib/alphalist/lib/certificate-templates.ts";
import { returnTemplate } from "#lib/alphalist/lib/return-templates.ts";
import { returnNames, type ReturnCode } from "#lib/alphalist/lib/return-data.ts";

afterEach(() => vi.unstubAllGlobals());

it("loads each certificate and return from its corresponding bundled PDF", async () => {
  const bytes = new Uint8Array([0, 255]).buffer;
  const fetch = vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => bytes });
  vi.stubGlobal("fetch", fetch);
  for (const kind of ["2304", "2306", "2307", "2316"] as const) {
    expect(await certificateTemplate(kind)).toBe(bytes);
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining(kind + ".pdf"));
  }
  for (const code of Object.keys(returnNames) as ReturnCode[]) {
    expect(await returnTemplate(code)).toBe(bytes);
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining(code + ".pdf"));
  }
});

it("preserves the public failure message and skips reading a failed response", async () => {
  const arrayBuffer = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, arrayBuffer }));
  await expect(certificateTemplate("2307")).rejects.toThrow("Form 2307 template could not be opened.");
  await expect(returnTemplate("1604E")).rejects.toThrow("The official BIR 1604E template could not be loaded.");
  expect(arrayBuffer).not.toHaveBeenCalled();
});

it("propagates transport and body failures without replacing the original value", async () => {
  const cause = { reason: "unavailable" };
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(cause).mockResolvedValue({
    ok: true, arrayBuffer: vi.fn().mockRejectedValue(cause)
  }));
  await expect(certificateTemplate("2307")).rejects.toBe(cause);
  await expect(returnTemplate("1604E")).rejects.toBe(cause);
});
