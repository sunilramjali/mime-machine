import JoinRoom from "@/components/JoinRoom";

export default function JoinPage({ params }: { params: { code: string } }) {
  return <JoinRoom code={params.code.toUpperCase()} />;
}
