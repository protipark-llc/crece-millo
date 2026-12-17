"use client";

import type { ComponentProps } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { Lienzo } from "./lienzo";

export default function LienzoConProveedor(p: ComponentProps<typeof Lienzo>) {
  return (
    <ReactFlowProvider>
      <Lienzo {...p} />
    </ReactFlowProvider>
  );
}
