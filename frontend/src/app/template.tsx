import type { PropsWithChildren } from "react";
import { PageEntrance } from "@/components/motion/motion-primitives";

export default function Template({ children }: PropsWithChildren) {
  return <PageEntrance>{children}</PageEntrance>;
}
