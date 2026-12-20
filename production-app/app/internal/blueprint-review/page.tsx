import {notFound} from "next/navigation";
import {operator} from "@/lib/server/blueprint-delivery";
import ReviewQueue from "./ReviewQueue";
export const dynamic="force-dynamic";
export default async function Page(){
 const reviewer=await operator();if(!reviewer)notFound();
 return <main className="section"><p className="eyebrow dark">PRIVATE · INTELLIGENCE STUDIO</p><h1>Blueprint review and release</h1><p>Review the exact PDF, its personal evidence, package coverage, sources, uncertainties, layout and privacy before approving. Approval alone does not deliver the document.</p><ReviewQueue /></main>
}
