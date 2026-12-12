import { NextResponse } from "next/server";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";

function registeredEmail(docId: string, data: { email?: string }): string {
  return String(data.email || docId || "").trim().toLowerCase();
}

function nameMatches(
  data: { lastName?: string; firstName?: string },
  lastName: string,
  firstName: string
): boolean {
  return (data.lastName || "").trim() === lastName && (data.firstName || "").trim() === firstName;
}

export async function POST(req: Request) {
  try {
    const { lastName, firstName, email } = await req.json();

    const cleanLastName = (lastName || "").trim();
    const cleanFirstName = (firstName || "").trim();
    const cleanEmail = (email || "").trim().toLowerCase();

    if (!cleanLastName || !cleanFirstName || !cleanEmail) {
      return NextResponse.json(
        { error: "苗字・名前・メールアドレスを入力してください" },
        { status: 400 }
      );
    }

    const mismatch = NextResponse.json(
      { error: "アサインシステムに登録されている苗字・名前・メールアドレスと一致しません" },
      { status: 404 }
    );

    // ドキュメントIDはアサインシステムのメールアドレス
    const memberRef = doc(db, "members", cleanEmail);
    const memberSnap = await getDoc(memberRef);
    let targetId = "";
    let data: { lastName?: string; firstName?: string; email?: string } | null = null;

    if (memberSnap.exists()) {
      const memberData = memberSnap.data();
      if (
        nameMatches(memberData, cleanLastName, cleanFirstName) &&
        registeredEmail(memberSnap.id, memberData) === cleanEmail
      ) {
        targetId = memberSnap.id;
        data = memberData;
      }
    }

    if (!data) {
      const emailQuery = query(collection(db, "members"), where("email", "==", cleanEmail));
      const emailSnap = await getDocs(emailQuery);
      const matched = emailSnap.docs.find((item) => {
        const itemData = item.data();
        return nameMatches(itemData, cleanLastName, cleanFirstName) && registeredEmail(item.id, itemData) === cleanEmail;
      });
      if (matched) {
        targetId = matched.id;
        data = matched.data();
      }
    }

    if (!data) {
      const fixedRef = doc(db, "fixed_members", cleanEmail);
      const fixedSnap = await getDoc(fixedRef);
      if (fixedSnap.exists()) {
        const fixedData = fixedSnap.data();
        if (
          nameMatches(fixedData, cleanLastName, cleanFirstName) &&
          registeredEmail(fixedSnap.id, fixedData) === cleanEmail
        ) {
          targetId = fixedSnap.id;
          data = fixedData;
        }
      }
    }

    if (!targetId || !data) {
      return mismatch;
    }

    const session = {
      memberId: targetId,
      name: `${data.lastName || cleanLastName} ${data.firstName || cleanFirstName}`,
      email: registeredEmail(targetId, data),
      loginAt: new Date().toISOString(),
    };

    return NextResponse.json({
      success: true,
      session,
    });
  } catch (e: unknown) {
    console.error("ログインAPI内部でエラーが発生しました:", e);
    return NextResponse.json(
      { error: "サーバーエラー" },
      { status: 500 }
    );
  }
}
