'use client';

import { useId, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Upload } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { uploadOfflineImage } from '@/lib/videoGeneration/offline/api';
import { IMAGE_TYPES, imageDetailsSchema, imageFileProblem, type ImageDetails } from '@/lib/videoGeneration/offline/types';

const EMPTY: ImageDetails = { title: '', caption: '', credit: '', rightsConfirmed: false };

/** Adds the teacher's own picture. The rights confirmation is required: a video is published, and the school answers for what is in it. */
export function SourceImageUpload({ chapterId, onUploaded }: { chapterId: string; onUploaded: () => void }) {
  const id = useId();
  // A file input cannot be cleared through state, so a new key replaces it after an upload.
  const [inputKey, setInputKey] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const { register, handleSubmit, reset, formState } = useForm<ImageDetails>({ resolver: zodResolver(imageDetailsSchema), defaultValues: EMPTY });
  const { errors, isSubmitting } = formState;

  const submit = handleSubmit(async (details) => {
    const problem = imageFileProblem(file);
    setFileError(problem);
    if (problem || !file) return;
    setServerError(null);
    try {
      await uploadOfflineImage(chapterId, file, details);
      reset(EMPTY);
      setFile(null);
      setInputKey((key) => key + 1);
      onUploaded();
    } catch (cause) {
      setServerError(cause instanceof Error ? cause.message : "Couldn't add the picture.");
    }
  });

  const problem = (message: string | undefined | null, key: string) =>
    message ? (
      <p id={`${id}-${key}`} role="alert" className="mt-1 text-xs text-destructive">
        {message}
      </p>
    ) : null;

  return (
    <form
      onSubmit={(event) => {
        // The file check runs even when another field is wrong, so both are reported together.
        setFileError(imageFileProblem(file));
        void submit(event);
      }}
      noValidate
      className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2"
    >
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-file`} className="mb-1 block text-xs font-semibold text-foreground">
          Picture (PNG, JPEG or WebP, up to 8 MB)
        </label>
        <input
          key={inputKey}
          id={`${id}-file`}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          aria-invalid={fileError ? true : undefined}
          onChange={(event) => {
            const next = event.target.files?.[0] ?? null;
            setFile(next);
            setFileError(next ? imageFileProblem(next) : null);
          }}
          className="block w-full rounded-lg text-sm text-foreground outline-none file:mr-3 file:h-8 file:rounded-lg file:border file:border-border file:bg-background file:px-3 file:text-sm file:font-medium file:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {problem(fileError, 'file-error')}
      </div>
      <div>
        <label htmlFor={`${id}-title`} className="mb-1 block text-xs font-semibold text-foreground">
          Title
        </label>
        <Input id={`${id}-title`} {...register('title')} aria-invalid={errors.title ? true : undefined} />
        {problem(errors.title?.message, 'title-error')}
      </div>
      <div>
        <label htmlFor={`${id}-credit`} className="mb-1 block text-xs font-semibold text-foreground">
          Credit (optional)
        </label>
        <Input id={`${id}-credit`} {...register('credit')} aria-invalid={errors.credit ? true : undefined} />
        {problem(errors.credit?.message, 'credit-error')}
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${id}-caption`} className="mb-1 block text-xs font-semibold text-foreground">
          Caption (optional)
        </label>
        <Input id={`${id}-caption`} {...register('caption')} aria-invalid={errors.caption ? true : undefined} />
        {problem(errors.caption?.message, 'caption-error')}
      </div>
      <div className="sm:col-span-2">
        <label className="flex items-start gap-2 text-sm text-foreground">
          <input type="checkbox" {...register('rightsConfirmed')} className="mt-0.5 size-4 rounded border-input outline-none focus-visible:ring-3 focus-visible:ring-ring/50" />
          The school has the right to use this picture in a video.
        </label>
        {problem(errors.rightsConfirmed?.message, 'rights-error')}
      </div>
      <div className="sm:col-span-2">
        {problem(serverError, 'server-error')}
        <Button type="submit" disabled={isSubmitting}>
          <Upload aria-hidden />
          {isSubmitting ? 'Uploading' : 'Upload picture'}
        </Button>
      </div>
    </form>
  );
}
