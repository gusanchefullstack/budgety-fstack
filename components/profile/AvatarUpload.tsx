"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, type ReactNode } from "react";
import { uploadAvatarAction, type AvatarState } from "@/actions/profile";
import { FormMessage } from "@/components/auth/FormMessage";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

type AvatarUploadProps = { src: string | null; initial: string };

export function AvatarUpload({ src, initial }: AvatarUploadProps): ReactNode {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<AvatarState, FormData>(uploadAvatarAction, {});

  useEffect(() => {
    if (state.success) router.refresh();
  }, [state, router]);

  return (
    <form action={formAction} className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Avatar className="size-16">
        {src ? <AvatarImage src={src} alt="Your profile photo" /> : null}
        <AvatarFallback className="text-lg">{initial}</AvatarFallback>
      </Avatar>
      <div className="flex flex-1 flex-col gap-2">
        <Label htmlFor="avatar">Profile photo</Label>
        <input
          id="avatar"
          name="avatar"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-describedby="avatar-hint"
          className="text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-secondary file:px-3 file:py-1 file:text-secondary-foreground"
        />
        <p id="avatar-hint" className="text-xs text-muted-foreground">
          PNG, JPG or WebP, up to 2 MB.
        </p>
      </div>
      <Button type="submit" variant="outline" disabled={pending} aria-busy={pending}>
        {pending ? "Uploading…" : "Upload photo"}
      </Button>
      <div className="sm:basis-full">
        <FormMessage
          message={state.error ?? (state.success ? "Photo updated" : undefined)}
          tone={state.error ? "error" : "success"}
        />
      </div>
    </form>
  );
}
