import ManageConsole from "@/components/sites/campus-lost-found/ManageConsole";

export const metadata = {
  title: "Management Console | Campus Lost & Found",
  description: "Role-gated campus lost & found operations, submissions inbox, verification, DPDP privacy controls, and audit ledger.",
};

export default function ManagePage() {
  return <ManageConsole />;
}
