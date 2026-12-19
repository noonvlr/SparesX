import { absoluteUrl } from "@/lib/seo/site";

export default function AgentHeadLinks() {
  return (
    <link rel="describedby" href={absoluteUrl("/llms.txt")} type="text/plain" />
  );
}
