/** Who answers when a link or a file has to be asked about (components/Safety/SafetyHost). */
import { setLinkAsker, type LinkAsk } from './outside-links';
import { setSafetyHost, type FileToSave, type SafetyReportTarget } from './file-safety';

export type SafetyAsk = { link: LinkAsk } | { file: FileToSave } | { report: SafetyReportTarget };
type Host = (ask: SafetyAsk) => void;

let root: Host | null = null;
const inSheets: Host[] = [];

const send: Host = (ask) => (inSheets[inSheets.length - 1] ?? root)?.(ask);
function settle(): void {
  const any = !!root || inSheets.length > 0;
  setLinkAsker(any ? (link) => send({ link }) : null);
  setSafetyHost(any ? send : null);
}

export function addSafetyHost(host: Host, nested: boolean): () => void {
  if (nested) inSheets.push(host);
  else root = host;
  settle();
  return () => {
    const at = inSheets.indexOf(host);
    if (at >= 0) inSheets.splice(at, 1);
    if (root === host) root = null;
    settle();
  };
}
