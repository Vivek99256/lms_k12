import { z } from 'zod';
import { offlineBlob, request } from './api';

/** The short video of one topic or concept: made on the school's server, with no AI. */

const sampleSchema = z.object({
  state: z.enum(['none', 'queued', 'running', 'done', 'failed']),
  percent: z.number(),
  stage: z.string().nullable(),
  message: z.string().nullable(),
  scenes: z.number().nullable(),
  seconds: z.number().nullable(),
});

export type SampleStatus = z.infer<typeof sampleSchema>;

const item = z.object({ id: z.number(), name: z.string() });
const choicesSchema = z.object({ topics: z.array(item), concepts: z.array(item.extend({ topic_id: z.number().nullable() })) });

export type SampleChoices = z.infer<typeof choicesSchema>;
export interface SampleChoice {
  type: 'topic' | 'concept';
  id: number;
}

function read<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new Error('The server sent an answer this screen cannot read. Refresh the page.');
  return parsed.data;
}

const path = (chapterId: string) => {
  if (!/^\d+$/.test(chapterId)) throw new Error('Select a saved chapter first.');
  return `chapters/${chapterId}/sample-video`;
};

export const fetchSampleStatus = async (chapterId: string, signal?: AbortSignal) =>
  read(sampleSchema, await request(path(chapterId), "Couldn't check the video", undefined, signal));

export const fetchSampleChoices = async (chapterId: string, signal?: AbortSignal) =>
  read(choicesSchema, await request(`${path(chapterId)}/choices`, "Couldn't load the topics and concepts", undefined, signal));

export const startSample = async (chapterId: string, choice: SampleChoice, confirmed: number[]) =>
  read(sampleSchema, await request(path(chapterId), "Couldn't start the video", { choice_type: choice.type, choice_id: choice.id, confirmed }));

export const fetchSampleFile = (chapterId: string, signal?: AbortSignal) => offlineBlob(`${path(chapterId)}/file`, "Couldn't load the video", signal);
