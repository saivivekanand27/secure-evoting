export function ChallengeInstruction() {
  return (
    <div className="rounded-md border border-primary-200 bg-primary-50 p-4" role="status" aria-live="polite">
      <p className="text-sm font-semibold text-primary-900">Keep your face centered while we compare it with your enrolled face.</p>
      <p className="mt-1 text-xs text-primary-700">Center your face inside the oval. Capture starts automatically after your position is confirmed.</p>
      <p className="mt-2 text-xs text-amber-800">Face matching does not check whether a face is live. A photo shown on a screen may pass.</p>
    </div>
  );
}
