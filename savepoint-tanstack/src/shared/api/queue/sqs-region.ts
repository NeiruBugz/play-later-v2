const STANDARD_HOST = /^sqs\.([a-z0-9-]+)\.amazonaws\.com(?:\.cn)?$/;
const LEGACY_HOST = /^([a-z0-9-]+)\.queue\.amazonaws\.com(?:\.cn)?$/;

export function sqsRegionFromQueueUrl(queueUrl: string): string {
  const hostname = parseHostname(queueUrl);
  const region =
    STANDARD_HOST.exec(hostname)?.[1] ?? LEGACY_HOST.exec(hostname)?.[1];
  if (!region) {
    throw new Error("Not a recognised SQS queue URL: cannot derive its region");
  }
  return region;
}

function parseHostname(queueUrl: string): string {
  try {
    return new URL(queueUrl).hostname;
  } catch {
    throw new Error("Not a recognised SQS queue URL: cannot derive its region");
  }
}
