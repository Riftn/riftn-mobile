import React from "react";
import { useStages } from "../../context/StageContext";
import { useStageDub } from "../../libs/stage-dub";
export default function StagesModalsHost() {
  const { isModalOpen, initialModalView, currentSpace } = useStages();
  const { bill } = useStageDub();
  // The room shows its own bill; once it is closed or minimised, it shows here.
  const inRoom = isModalOpen && initialModalView === "live" && !!currentSpace;
  const Bill = bill && !inRoom ? require('./StageDub').StageDubBillSheet : null;
  if (!isModalOpen && !currentSpace) return Bill ? <Bill /> : null;
  const Surface = currentSpace ? require('./LiveStageModal').default : require('./CreateStageModal').default;
  return <><Surface />{Bill && <Bill />}</>;
}
