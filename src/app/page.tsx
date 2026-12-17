"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signInAnonymously } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

export default function Home() {
  const router = useRouter();

  const [mode, setMode] = useState<"create" | "join" | null>(null);
  const [nickname, setNickname] = useState("");
  const [roomCode, setRoomCode] = useState("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function openModal(selectedMode: "create" | "join") {
    setMode(selectedMode);
    setError("");
    setNickname("");
    setRoomCode("");
    setSelectedFile(null);
    setPreviewUrl("");
  }

  function handleCloseModal() {
    if (loading) return;

    setMode(null);
    setError("");
    setSelectedFile(null);
    setPreviewUrl("");
  }

  async function uploadAvatar(
    roomId: string,
    userId: string,
    file: File
  ) {
    const extensions: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };

    const extension = extensions[file.type];

    if (!extension) {
      throw new Error("Unsupported image format.");
    }

    const imagePath = `${roomId}/${userId}/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from("chat-images")
      .upload(imagePath, file, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) throw uploadError;

    const { error: updateError } = await supabase.rpc(
      "set_player_avatar",
      {
        p_room_id: roomId,
        p_avatar_path: imagePath,
      }
    );

    if (updateError) {
      await supabase.storage
        .from("chat-images")
        .remove([imagePath]);

      throw updateError;
    }
  }

  async function handleSubmit() {
    setError("");

    if (!mode) return;

    if (!nickname.trim()) {
      setError("Please enter a nickname.");
      return;
    }

    if (mode === "join" && !roomCode.trim()) {
      setError("Please enter the room code.");
      return;
    }

    if (selectedFile) {
      const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/gif",
      ];

      if (!allowedTypes.includes(selectedFile.type)) {
        setError("Please select a JPG, PNG, WEBP or GIF image.");
        return;
      }

      if (selectedFile.size > 5 * 1024 * 1024) {
        setError("Image must be smaller than 5 MB.");
        return;
      }
    }

    setLoading(true);

    try {
      const user = await signInAnonymously();

      if (!user) {
        throw new Error("Could not sign in anonymously.");
      }

      let roomId: string;

      if (mode === "create") {
        const { data, error: createError } = await supabase.rpc(
          "create_room",
          {
            p_nickname: nickname.trim(),
            p_avatar: selectedFile ? null : "👤",
          }
        );

        if (createError) throw createError;

        const room = data?.[0];

        if (!room) {
          throw new Error("Could not create the room.");
        }

        roomId = room.room_id;
      } else {
        const { data, error: joinError } = await supabase.rpc(
          "join_room",
          {
            p_code: roomCode.trim().toUpperCase(),
            p_nickname: nickname.trim(),
            p_avatar: selectedFile ? null : "👤",
          }
        );

        if (joinError) throw joinError;

        const room = data?.[0];

        if (!room) {
          throw new Error("Could not join the room.");
        }

        roomId = room.room_id;
      }

      // رفع الصورة الشخصية قبل دخول الغرفة
      if (selectedFile) {
        await uploadAvatar(roomId, user.id, selectedFile);
      }

      // الانتقال إلى صفحة الدردشة
      router.push(`/room?id=${roomId}`);

    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  function handlePhotoSelect(file: File | undefined) {
    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Please select a JPG, PNG, WEBP or GIF image.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be smaller than 5 MB.");
      return;
    }

    setError("");
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  return (
    <main className="min-h-screen bg-[#F8F5EF] text-[#29243B] flex flex-col">

      {/* Navbar */}
      <nav className="flex items-center justify-between px-8 md:px-16 py-7">
        <h2 className="text-xl font-black tracking-widest">
          WHO ARE YOU<span className="text-[#8B6BD6]">.</span>
        </h2>

        <span className="text-sm text-[#777083] hidden sm:block">
          can you find them out?.
        </span>
      </nav>

      {/* Hero Section */}
      <section className="flex-1 flex flex-col items-center justify-center text-center px-6 pb-20">

        <h1 className="text-5xl sm:text-7xl md:text-8xl font-black tracking-tight leading-tight">
          WHO
          <br />
          ARE YOU<span className="text-[#9878DB]">?</span>
        </h1>

        <div className="mt-7 max-w-xl text-base sm:text-lg leading-9 text-[#777083]">
          <p dir="ltr" className="mb-3 font-medium">
            You know them. But do you really?
          </p>

          <p dir="rtl">
            كلكم في قروب واحد، محد داخل باسمه الحقيقي أو صورته!
            <br />
            سولفوا، اسألوا، وحاولوا تكتشفون بعض...
            <br />
            <span className="font-bold">
              هل تقدر تقفط أصدقاءك؟
            </span>
          </p>
        </div>

        {/* Buttons */}
        <div className="mt-10 flex flex-col sm:flex-row gap-4 w-full sm:w-auto">

          <button
            onClick={() => openModal("create")}
            className="rounded-xl bg-[#8060C8] px-9 py-4 font-semibold text-white shadow-lg shadow-purple-200 transition hover:bg-[#6D4DB5] hover:-translate-y-1"
          >
            Create a Room ↗
          </button>

          <button
            onClick={() => openModal("join")}
            className="rounded-xl border border-[#D9D1E8] bg-white px-9 py-4 font-semibold text-[#51456B] transition hover:bg-[#F0EAF9] hover:-translate-y-1"
          >
            Join a Room
          </button>

        </div>

        {/* Decorative Cards */}
        <div className="mt-20 flex items-center justify-center gap-4 sm:gap-8">

          <div className="rotate-[-8deg] rounded-2xl bg-[#E9DDF9] p-5 shadow-md">
            <span className="text-4xl">👀</span>
            <p className="mt-2 text-xs font-bold text-[#7655BB]">
              Who is this?
            </p>
          </div>

          <div className="translate-y-[-18px] rounded-2xl bg-[#E6E2F5] p-5 shadow-md">
            <span className="text-4xl">🎭</span>
            <p className="mt-2 text-xs font-bold text-[#7655BB]">
              Stay hidden
            </p>
          </div>

          <div className="rotate-[8deg] rounded-2xl bg-[#F0E2D8] p-5 shadow-md">
            <span className="text-4xl">💬</span>
            <p className="mt-2 text-xs font-bold text-[#A36B51]">
              Talk freely
            </p>
          </div>

        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E9E3DA] px-8 py-6 text-center text-xs text-[#9991A1]">
        Made for friends, filled with mysteries. © 2026 Who Are You?
      </footer>

      {/* Create / Join Modal */}
      {mode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 overflow-y-auto">

          <div className="my-8 w-full max-w-md rounded-3xl bg-white p-7 shadow-2xl">

            <button
              onClick={handleCloseModal}
              disabled={loading}
              className="float-right text-xl text-gray-400 disabled:opacity-40"
            >
              ✕
            </button>

            <h2 className="mb-2 text-2xl font-black text-[#29243B]">
              {mode === "create" ? "Create your room" : "Join a room"}
            </h2>

            <p className="mb-6 text-sm text-[#777083]">
              Choose your identity. Stay mysterious!
            </p>

            {/* Nickname */}
            <label className="mb-2 block text-sm font-semibold">
              Your nickname
            </label>

            <input
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={20}
              placeholder="Enter a nickname..."
              className="mb-5 w-full rounded-xl border border-[#D9D1E8] p-3 outline-none focus:border-[#8060C8]"
            />

            {/* Room Code */}
            {mode === "join" && (
              <>
                <label className="mb-2 block text-sm font-semibold">
                  Room code
                </label>

                <input
                  value={roomCode}
                  onChange={(e) =>
                    setRoomCode(e.target.value.toUpperCase())
                  }
                  maxLength={6}
                  placeholder="Enter 6-digit code..."
                  className="mb-5 w-full rounded-xl border border-[#D9D1E8] p-3 uppercase outline-none focus:border-[#8060C8]"
                />
              </>
            )}

            {/* Profile Picture */}
            <label className="mb-3 block text-sm font-semibold">
              Upload your profile picture
            </label>

            <div className="mb-6 flex flex-col items-center">

              <div className="mb-4 flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-[#D9D1E8] bg-[#F8F5EF]">

                {previewUrl ? (
                  <img
                    src={previewUrl}
                    alt="Profile preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-4xl">👤</span>
                )}

              </div>

              <label className="cursor-pointer rounded-xl bg-[#E9DDF9] px-5 py-3 text-sm font-semibold text-[#7655BB] transition hover:bg-[#DED0F5]">

                Choose a photo

                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  disabled={loading}
                  onChange={(e) => {
                    handlePhotoSelect(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />

              </label>

              <p className="mt-2 text-xs text-[#9991A1]">
                PNG, JPG, WEBP or GIF · Max 5 MB
              </p>

            </div>

            {/* Error */}
            {error && (
              <p className="mb-4 break-words text-sm text-red-500">
                {error}
              </p>
            )}

            {/* Submit Button */}
            <button
              onClick={handleSubmit}
              disabled={loading}
              className="w-full rounded-xl bg-[#8060C8] py-4 font-bold text-white transition hover:bg-[#6D4DB5] disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : mode === "create"
                  ? "Create Room"
                  : "Join Room"}
            </button>

          </div>
        </div>
      )}

    </main>
  );
}