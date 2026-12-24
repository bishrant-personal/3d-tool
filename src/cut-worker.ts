// Cutting can take a while, so it runs in its own thread and the server keeps answering.
import { parentPort, workerData } from "node:worker_threads";
import { cutUp, type CutJob } from "./split.ts";

cutUp(workerData as CutJob).then((cut) => parentPort!.postMessage({ cut }), (e) => parentPort!.postMessage({ error: (e as Error).message }));
