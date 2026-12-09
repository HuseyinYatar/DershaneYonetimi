import { useMutation } from "@tanstack/react-query";
import { omrApi, unwrap } from "../client";

// Reads the photo on the server; a rejected sheet comes back as a ProblemDetail and is toasted globally.
export function useUploadScan() {
  return useMutation({
    mutationFn: ({ image, mockExamId }: { image: File; mockExamId: string }) =>
      unwrap(
        omrApi.POST("/api/v1/omr/scans", {
          // The typed body only satisfies the schema; the serializer builds the real multipart body.
          body: { image: "", mockExamId },
          bodySerializer: () => {
            const form = new FormData();
            form.append("image", image);
            form.append("mockExamId", mockExamId);
            return form;
          },
        }),
      ),
  });
}
