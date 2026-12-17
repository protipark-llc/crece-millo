import { afterEach, describe, expect, it, vi } from "vitest";
import { cuentaConFlujos } from "@/lib/flujos/acceso";

describe("interruptor de Flujos", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("sin la variable nadie lo ve", () => {
    vi.stubEnv("FLUJOS_CUENTAS", "");
    expect(cuentaConFlujos("a@ficticio.test")).toBe(false);
  });
  it("solo las cuentas de la lista, sin importar mayúsculas ni espacios", () => {
    vi.stubEnv("FLUJOS_CUENTAS", " A@ficticio.test , b@ficticio.test");
    expect(cuentaConFlujos("a@Ficticio.test")).toBe(true);
    expect(cuentaConFlujos("c@ficticio.test")).toBe(false);
    expect(cuentaConFlujos("")).toBe(false);
  });
  it("«todas» lo abre para cualquiera", () => {
    vi.stubEnv("FLUJOS_CUENTAS", "todas");
    expect(cuentaConFlujos("c@ficticio.test")).toBe(true);
  });
});
