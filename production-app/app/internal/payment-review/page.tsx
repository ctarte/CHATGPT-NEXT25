import {notFound} from "next/navigation";
import {paymentOperator} from "@/lib/server/payment-review";
import PaymentReviewQueue from "./PaymentReviewQueue";
export const dynamic="force-dynamic";
export default async function Page(){
 if(!(await paymentOperator()))notFound();
 return <main className="section"><p className="eyebrow dark">PRIVATE · PAYMENT ADMINISTRATION</p><h1>Payment review</h1><p>Review suspended accounts. No funds move on this page. Saved Discovery and Blueprint documents remain private. Only a verified won dispute is eligible for restoration; full refunds require separate customer-service resolution.</p><PaymentReviewQueue/></main>
}
