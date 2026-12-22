// src/components/admin/products/ProductImagesManager.tsx

"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import {
  Star,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  Check,
  Plus,
  X,
  Upload,
} from "lucide-react";

interface ProductImage {
  id: string;
  url: string;
  alt: string | null;
  position: number;
  isPrimary: boolean;
  isHidden: boolean;
}

interface ProductImagesManagerProps {
  productId: string;
  images: ProductImage[];
}

export function ProductImagesManager({
  productId,
  images: initialImages,
}: ProductImagesManagerProps) {
  const [images, setImages] = useState(initialImages);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [hiddenImages, setHiddenImages] = useState<Set<string>>(
    () => new Set(initialImages.filter((img) => img.isHidden).map((img) => img.id))
  );

  const [showAdd, setShowAdd] = useState(false);

  // URL
  const [urlsText, setUrlsText] = useState("");
  const [addingUrls, setAddingUrls] = useState(false);

  // Upload
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleSetPrimary(imageId: string) {
    setLoadingId(imageId);
    try {
      const response = await fetch(`/api/admin/products/${productId}/images`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageId, isPrimary: true }),
      });
      if (!response.ok) throw new Error("Erro");
      setImages((prev) =>
        prev.map((img) => ({ ...img, isPrimary: img.id === imageId }))
      );
    } catch (error) {
      console.error(error);
      alert("Erro ao definir imagem principal");
    } finally {
      setLoadingId(null);
    }
  }

  async function handleDelete(imageId: string) {
    if (!confirm("Tens a certeza que queres remover esta imagem?")) return;
    setLoadingId(imageId);
    try {
      const response = await fetch(`/api/admin/products/${productId}/images`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageId }),
      });
      if (!response.ok) throw new Error("Erro");
      setImages((prev) => prev.filter((img) => img.id !== imageId));
      setHiddenImages((prev) => {
        const next = new Set(prev);
        next.delete(imageId);
        return next;
      });
    } catch (error) {
      console.error(error);
      alert("Erro ao remover imagem");
    } finally {
      setLoadingId(null);
    }
  }

  async function handleToggleHidden(imageId: string) {
    const currentlyHidden = hiddenImages.has(imageId);
    const newHidden = !currentlyHidden;
    setLoadingId(imageId);
    try {
      const response = await fetch(`/api/admin/products/${productId}/images`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageId, isHidden: newHidden }),
      });
      if (!response.ok) throw new Error("Erro");
      setHiddenImages((prev) => {
        const next = new Set(prev);
        if (newHidden) next.add(imageId);
        else next.delete(imageId);
        return next;
      });
      setImages((prev) =>
        prev.map((img) =>
          img.id === imageId ? { ...img, isHidden: newHidden } : img
        )
      );
    } catch (error) {
      console.error(error);
      alert("Erro ao esconder imagem");
    } finally {
      setLoadingId(null);
    }
  }

  async function handleAddUrls() {
    const urls = urlsText
      .split(/\r?\n/)
      .map((u) => u.trim())
      .filter((u) => /^https?:\/\//.test(u));

    if (urls.length === 0) {
      alert("Cola pelo menos um URL válido (http:// ou https://)");
      return;
    }

    setAddingUrls(true);
    try {
      const response = await fetch(`/api/admin/products/${productId}/images`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Erro ao adicionar");
      }
      window.location.reload();
    } catch (error) {
      console.error(error);
      alert(error instanceof Error ? error.message : "Erro ao adicionar imagens");
    } finally {
      setAddingUrls(false);
    }
  }

  async function handleUploadFiles(files: FileList | null) {
    if (!files || files.length === 0) return;

    setUploading(true);
    try {
      const formData = new FormData();
      for (const f of Array.from(files)) {
        formData.append("files", f);
      }

      const response = await fetch(
        `/api/admin/products/${productId}/images/upload`,
        {
          method: "POST",
          body: formData,
        }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Erro no upload");
      }

      window.location.reload();
    } catch (error) {
      console.error(error);
      alert(error instanceof Error ? error.message : "Erro ao fazer upload");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="space-y-4">
      {/* BARRA DE AÇÕES */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-zinc-500">
          {images.length === 0
            ? "Este produto não tem imagens."
            : `${images.length} imagem(ns)`}
        </p>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-2 h-9 px-4 text-sm font-semibold rounded-xl bg-pink-500 text-white hover:bg-pink-600 transition-all cursor-pointer"
        >
          {showAdd ? <X size={16} /> : <Plus size={16} />}
          {showAdd ? "Cancelar" : "Adicionar imagens"}
        </button>
      </div>

      {/* PAINEL DE ADICIONAR */}
      {showAdd && (
        <div className="rounded-xl border border-pink-200 bg-pink-50/50 p-4 space-y-5">
          {/* ── Upload do PC ── */}
          <div>
            <p className="text-sm font-semibold text-zinc-700 mb-2">
              📁 Importar do computador
            </p>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                handleUploadFiles(e.dataTransfer.files);
              }}
              className="rounded-xl border-2 border-dashed border-pink-300 bg-white p-4 text-center"
            >
              <Upload size={22} className="mx-auto text-pink-400" />
              <p className="mt-2 text-xs text-zinc-600">
                Arrasta imagens para aqui ou
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="mt-2 inline-flex items-center gap-2 h-9 px-4 text-sm font-semibold rounded-xl bg-white text-pink-600 border-2 border-pink-300 hover:bg-pink-50 transition-all disabled:opacity-50 cursor-pointer"
              >
                {uploading ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    A enviar...
                  </>
                ) : (
                  <>Escolher ficheiros</>
                )}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                multiple
                className="hidden"
                onChange={(e) => handleUploadFiles(e.target.files)}
              />
              <p className="mt-2 text-[11px] text-zinc-400">
                JPG, PNG, WEBP, GIF, AVIF · máx. 10 MB cada
              </p>
            </div>
          </div>

          {/* ── Colar URLs ── */}
          <div>
            <p className="text-sm font-semibold text-zinc-700 mb-2">
              🔗 Ou cola URLs (um por linha)
            </p>
            <textarea
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              rows={4}
              placeholder={
                "https://exemplo.com/imagem1.jpg\nhttps://exemplo.com/imagem2.jpg"
              }
              className="w-full rounded-xl border-2 border-zinc-200 px-3 py-2 text-sm text-zinc-900 font-mono focus:border-pink-500 focus:ring-2 focus:ring-pink-200 outline-none"
            />
            <button
              type="button"
              onClick={handleAddUrls}
              disabled={addingUrls}
              className="mt-2 inline-flex items-center gap-2 h-10 px-5 text-sm font-bold rounded-xl bg-pink-500 text-white hover:bg-pink-600 transition-all disabled:opacity-50 cursor-pointer"
            >
              {addingUrls ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  A adicionar...
                </>
              ) : (
                <>
                  <Plus size={16} />
                  Adicionar URLs
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* GRELHA DE IMAGENS */}
      {images.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-8 text-center">
          <p className="text-sm text-zinc-500">
            Este produto não tem imagens. Clica em &quot;Adicionar imagens&quot;
            para começar.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {images.map((image) => {
            const isLoading = loadingId === image.id;
            const isHidden = hiddenImages.has(image.id);
            return (
              <div
                key={image.id}
                className={`
                  group relative overflow-hidden rounded-xl border-2 bg-white shadow-sm
                  transition-all
                  ${image.isPrimary ? "border-pink-500 ring-2 ring-pink-500/20" : "border-zinc-200"}
                  ${isHidden ? "opacity-40" : ""}
                `}
              >
                <div className="relative aspect-square w-full bg-zinc-50">
                  <Image
                    src={image.url}
                    alt={image.alt ?? "Imagem"}
                    fill
                    sizes="200px"
                    className="object-contain p-2"
                    unoptimized
                  />
                  {image.isPrimary && (
                    <div className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-pink-500 text-white shadow-lg">
                      <Star size={12} fill="currentColor" />
                    </div>
                  )}
                  {isHidden && (
                    <div className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-zinc-800 text-white shadow-lg">
                      <EyeOff size={12} />
                    </div>
                  )}
                  {isLoading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/80 backdrop-blur-sm">
                      <Loader2 size={24} className="animate-spin text-pink-500" />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-1 border-t border-zinc-100 bg-white p-2">
                  <button
                    type="button"
                    onClick={() => handleSetPrimary(image.id)}
                    disabled={image.isPrimary || isLoading || isHidden}
                    title={
                      isHidden
                        ? "Imagem escondida não pode ser principal"
                        : image.isPrimary
                          ? "Já é a principal"
                          : "Definir como principal"
                    }
                    className={`
                      flex h-8 w-8 items-center justify-center rounded-lg transition-all
                      ${image.isPrimary ? "cursor-default bg-pink-50 text-pink-500" : "cursor-pointer text-zinc-500 hover:bg-pink-50 hover:text-pink-500"}
                      disabled:opacity-50
                    `}
                  >
                    {image.isPrimary ? <Check size={16} /> : <Star size={16} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleHidden(image.id)}
                    disabled={isLoading}
                    title={isHidden ? "Mostrar na loja" : "Esconder da loja"}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-all hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer disabled:opacity-50"
                  >
                    {isHidden ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(image.id)}
                    disabled={isLoading}
                    title="Remover imagem"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-all hover:bg-red-50 hover:text-red-500 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}