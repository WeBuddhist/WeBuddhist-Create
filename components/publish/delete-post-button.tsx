"use client"

import { useTranslations } from "next-intl"
import { useMutation } from "@tanstack/react-query"

import { TrashIcon } from "@/components/icons"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { unwrap } from "@/components/publish/unwrap"
import { deletePostAction } from "@/app/[locale]/studio/publish/actions"

type Props = {
  postId: string
  /** What is lost, in the creator's terms. */
  description: string
  disabled?: boolean
  /** The post is gone, before the page has changed to the gallery. */
  onDeleted?: () => void
  onError: (message: string) => void
}

export function DeletePostButton({ postId, description, disabled, onDeleted, onError }: Props) {
  const t = useTranslations("publish.deletePostButton")
  const tActions = useTranslations("common.actions")
  const remove = useMutation({
    mutationFn: () => unwrap(deletePostAction(postId)),
    onSuccess: onDeleted,
    onError: (error) => onError(error.message),
  })
  // Deleted, the page is about to change to the gallery; the button stays busy until it does.
  const removing = remove.isPending || remove.isSuccess
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="ghost" disabled={disabled || removing} />}>
        {removing ? <Spinner data-icon="inline-start" /> : <TrashIcon data-icon="inline-start" />}
        {tActions("delete")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("title")}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("keep")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => remove.mutate()}>
            {tActions("delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
