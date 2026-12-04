const AWS_REGION_LABEL = /^[a-z]{2}(?:-[a-z]+)+-\d+$/;
const GLOBAL_LEGACY_HOST = "queue.amazonaws.com";
const GLOBAL_LEGACY_REGION = "us-east-1";

export function sqsRegionFromQueueUrl(queueUrl: string): string | undefined {
  const hostname = hostnameOf(queueUrl);
  if (hostname === GLOBAL_LEGACY_HOST) {
    return GLOBAL_LEGACY_REGION;
  }
  return hostname?.split(".").find((label) => AWS_REGION_LABEL.test(label));
}

function hostnameOf(queueUrl: string): string | undefined {
  try {
    return new URL(queueUrl).hostname;
  } catch {
    return undefined;
  }
}
