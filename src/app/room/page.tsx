"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Player = {
  id: string;
  user_id: string;
  nickname: string;
  avatar: string | null;
};

type Message = {
  id: string;
  room_id: string;
  player_id: string;
  content: string | null;
  image_path: string | null;
  created_at: string;
};

export default function RoomPage() {
  const router = useRouter();

  const [roomId, setRoomId] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");

  const [players, setPlayers] = useState<Player[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);

  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});
  const [messageImageUrls, setMessageImageUrls] = useState<
    Record<string, string>
  >({});

  const [messageText, setMessageText] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // قراءة رقم الغرفة من الرابط
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");

    if (id) {
      setRoomId(id);
    } else {
      setError("Room not found.");
      setLoading(false);
    }
  }, []);

  // تحميل بيانات الغرفة
  useEffect(() => {
    if (!roomId) return;

    let mounted = true;

    async function loadRoom() {
      try {
        
        setError("");

        const { data: authData, error: authError } =
          await supabase.auth.getUser();

        if (authError || !authData.user) {
          router.push("/");
          return;
        }

        if (!mounted) return;

        setCurrentUserId(authData.user.id);

        const [roomResult, playersResult, messagesResult] =
          await Promise.all([
            supabase
              .from("rooms")
              .select("code")
              .eq("id", roomId)
              .single(),

            supabase
              .from("players")
              .select("id, user_id, nickname, avatar")
              .eq("room_id", roomId),

            supabase
              .from("messages")
              .select(
                "id, room_id, player_id, content, image_path, created_at"
              )
              .eq("room_id", roomId)
              .order("created_at", { ascending: true }),
          ]);

        if (roomResult.error) throw roomResult.error;
        if (playersResult.error) throw playersResult.error;
        if (messagesResult.error) throw messagesResult.error;

        if (!mounted) return;

        setRoomCode(roomResult.data.code);

        const loadedPlayers = playersResult.data as Player[];
        const loadedMessages = messagesResult.data as Message[];

        setPlayers(loadedPlayers);
        setMessages(loadedMessages);

        // تحميل صور اللاعبين
        const newAvatarUrls: Record<string, string> = {};

        await Promise.all(
          loadedPlayers.map(async (player) => {
            if (!player.avatar || !player.avatar.includes("/")) return;

            const { data } = await supabase.storage
              .from("chat-images")
              .createSignedUrl(player.avatar, 3600);

            if (data?.signedUrl) {
              newAvatarUrls[player.id] = data.signedUrl;
            }
          })
        );

        // تحميل صور الرسائل
        const newMessageImageUrls: Record<string, string> = {};

        await Promise.all(
          loadedMessages.map(async (message) => {
            if (!message.image_path) return;

            const { data } = await supabase.storage
              .from("chat-images")
              .createSignedUrl(message.image_path, 3600);

            if (data?.signedUrl) {
              newMessageImageUrls[message.id] = data.signedUrl;
            }
          })
        );

        if (!mounted) return;

        setAvatarUrls(newAvatarUrls);
        setMessageImageUrls(newMessageImageUrls);
      } catch (err) {
        console.error(err);
        if (mounted) {
          setError("Could not load the room. Please try again.");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadRoom();

    // الاستماع للرسائل واللاعبين الجدد
    const channel = supabase
      .channel(`room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          loadRoom();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "players",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          loadRoom();
        }
      )
      .subscribe();

    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, [roomId, router]);

  // النزول لآخر رسالة تلقائيًا
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // معاينة الصورة قبل الإرسال
  useEffect(() => {
    if (!selectedImage) {
      setPreviewUrl("");
      return;
    }

    const url = URL.createObjectURL(selectedImage);
    setPreviewUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [selectedImage]);

  // اختيار صورة
  function handleImageSelect(file: File | undefined) {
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
      setError("Image size must be less than 5 MB.");
      return;
    }

    setError("");
    setSelectedImage(file);
  }

  // إرسال الرسالة
  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();

    const text = messageText.trim();

    if (!text && !selectedImage) return;
    if (text.length > 2000) {
      setError("Message is too long.");
      return;
    }

    setSending(true);
    setError("");

    let uploadedPath: string | null = null;

    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        throw new Error("Please sign in again.");
      }

      // رفع الصورة إذا تم اختيارها
      if (selectedImage) {
        const extension =
          selectedImage.name.split(".").pop()?.toLowerCase() || "jpg";

        uploadedPath = `${roomId}/${user.id}/${crypto.randomUUID()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from("chat-images")
          .upload(uploadedPath, selectedImage, {
            contentType: selectedImage.type,
            upsert: false,
          });

        if (uploadError) throw uploadError;
      }

      // حفظ الرسالة في قاعدة البيانات
      const { error: messageError } = await supabase.rpc("send_message", {
        p_room_id: roomId,
        p_content: text || null,
        p_image_path: uploadedPath,
      });

      if (messageError) throw messageError;

      setMessageText("");
      setSelectedImage(null);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }

    } catch (err) {
      console.error(err);

      // حذف الصورة إذا فشل حفظ الرسالة
      if (uploadedPath) {
        await supabase.storage
          .from("chat-images")
          .remove([uploadedPath]);
      }

      setError(
        err instanceof Error ? err.message : "Could not send your message."
      );
    } finally {
      setSending(false);
    }
  }

  // نسخ كود الغرفة
  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy the room code.");
    }
  }

  // عرض صورة اللاعب
  function PlayerAvatar({ player }: { player: Player }) {
    const imageUrl = avatarUrls[player.id];

    if (imageUrl) {
      return (
        <img
          src={imageUrl}
          alt={player.nickname}
          className="w-11 h-11 rounded-full object-cover"
        />
      );
    }

    return (
      <div className="w-11 h-11 rounded-full bg-[#EDE5FA] flex items-center justify-center text-xl">
        {player.avatar || "👤"}
      </div>
    );
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#F8F5EF] flex items-center justify-center text-[#29243B]">
        <p className="font-semibold">Loading your room...</p>
      </main>
    );
  }

  if (error && !roomId) {
    return (
      <main className="min-h-screen bg-[#F8F5EF] flex flex-col items-center justify-center gap-4 text-[#29243B]">
        <p>{error}</p>
        <button onClick={() => router.push("/")} className="text-[#8060C8]">
          Go home
        </button>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#F8F5EF] text-[#29243B] p-4 md:p-8">
      <div className="max-w-7xl mx-auto">

        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <button
            onClick={() => router.push("/")}
            className="text-2xl font-black text-[#8060C8]"
          >
            Who Are You?
          </button>

          <div className="flex items-center gap-2 bg-white rounded-xl px-4 py-3 shadow-sm">
            <div>
              <p className="text-xs text-gray-500">ROOM CODE</p>
              <p className="font-black tracking-widest">{roomCode}</p>
            </div>

            <button
              onClick={copyRoomCode}
              className="bg-[#8060C8] text-white px-3 py-2 rounded-lg text-sm"
            >
              {copied ? "Copied!" : "Copy"}
            </button>
          </div>
        </header>

        {error && (
          <div className="mb-4 bg-red-100 text-red-700 p-3 rounded-xl text-sm">
            {error}
            <button
              onClick={() => setError("")}
              className="float-right font-bold"
            >
              ✕
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-5">

          {/* Players */}
          <aside className="bg-white rounded-2xl p-5 shadow-sm h-fit">
            <div className="flex items-center justify-between mb-5">
              <h2 className="font-black text-lg">Players</h2>
              <span className="bg-[#F0EAF9] text-[#8060C8] rounded-full px-3 py-1 text-sm font-bold">
                {players.length}
              </span>
            </div>

            <div className="space-y-4">
              {players.map((player) => (
                <div key={player.id} className="flex items-center gap-3">
                  <PlayerAvatar player={player} />

                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      {player.nickname}
                    </p>
                    <p className="text-xs text-gray-400">
                      {player.id ===
                      players.find((p) => p.id === player.id)?.id &&
                      messages.length >= 0
                        ? player.id &&
                          player.nickname &&
                          player.id ===
                            players.find((p) => p.id === player.id)?.id
                          ? ""
                          : ""
                        : ""}
                    </p>
                  </div>
                </div>
              ))}

              {players.length === 0 && (
                <p className="text-gray-400 text-sm">No players yet.</p>
              )}
            </div>
          </aside>

          {/* Chat */}
          <section className="bg-white rounded-2xl shadow-sm flex flex-col min-h-[70vh]">

            <div className="p-5 border-b border-gray-100">
              <h2 className="font-black text-lg">Room Chat</h2>
              <p className="text-sm text-gray-400">
                Chat with your friends and try to guess who they are!
              </p>
            </div>

            {/* Messages */}
            <div className="flex-1 p-4 md:p-6 space-y-5 overflow-y-auto max-h-[60vh]">
              {messages.length === 0 && (
                <div className="h-full flex flex-col items-center justify-center text-center py-16">
                  <span className="text-5xl mb-4">💬</span>
                  <p className="font-bold">No messages yet!</p>
                  <p className="text-sm text-gray-400">
                    Be the first one to start the conversation.
                  </p>
                </div>
              )}

              {messages.map((message) => {
                const sender = players.find(
                  (player) => player.id === message.player_id
                );

                const isMine = sender?.user_id === currentUserId;

                return (
                  <div
                    key={message.id}
                    className={`flex gap-3 ${
                      isMine ? "flex-row-reverse" : ""
                    }`}
                  >
                    {sender && <PlayerAvatar player={sender} />}

                    <div
                      className={`max-w-[80%] ${
                        isMine ? "items-end" : "items-start"
                      } flex flex-col`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-bold">
                          {sender?.nickname || "Unknown player"}
                        </span>
                        <span className="text-xs text-gray-400">
                          {new Date(message.created_at).toLocaleTimeString(
                            "en-SA",
                            {
                              hour: "2-digit",
                              minute: "2-digit",
                            }
                          )}
                        </span>
                      </div>

                      <div
                        className={`rounded-2xl p-3 break-words ${
                          isMine
                            ? "bg-[#8060C8] text-white rounded-tr-sm"
                            : "bg-[#F2EFF7] text-[#29243B] rounded-tl-sm"
                        }`}
                      >
                        {message.content && (
                          <p className="whitespace-pre-wrap">
                            {message.content}
                          </p>
                        )}

                        {message.image_path &&
                          messageImageUrls[message.id] && (
                            <img
                              src={messageImageUrls[message.id]}
                              alt="Chat image"
                              className="mt-2 rounded-xl max-w-full max-h-72 object-contain"
                            />
                          )}
                      </div>
                    </div>
                  </div>
                );
              })}

              <div ref={bottomRef} />
            </div>

            {/* Image preview */}
            {previewUrl && (
              <div className="px-5 pt-3 flex items-center gap-3">
                <img
                  src={previewUrl}
                  alt="Preview"
                  className="w-16 h-16 object-cover rounded-xl"
                />

                <button
                  onClick={() => setSelectedImage(null)}
                  className="text-red-500 text-sm font-semibold"
                >
                  Remove image ✕
                </button>
              </div>
            )}

            {/* Message input */}
            <form
              onSubmit={handleSendMessage}
              className="p-4 border-t border-gray-100 flex items-end gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => handleImageSelect(e.target.files?.[0])}
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-11 h-11 rounded-xl bg-[#F0EAF9] text-[#8060C8] text-xl shrink-0"
                title="Add image"
              >
                +
              </button>

              <textarea
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="Write a message..."
                rows={1}
                maxLength={2000}
                className="flex-1 resize-none outline-none bg-[#F8F5EF] rounded-xl px-4 py-3 text-sm min-w-0"
              />

              <button
                type="submit"
                disabled={sending || (!messageText.trim() && !selectedImage)}
                className="bg-[#8060C8] text-white rounded-xl px-5 py-3 font-bold disabled:opacity-50 shrink-0"
              >
                {sending ? "..." : "Send"}
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}