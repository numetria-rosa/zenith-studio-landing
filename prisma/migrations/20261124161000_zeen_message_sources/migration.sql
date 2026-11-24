-- Zeen travel: which knowledge-base documents an AI reply was answered from.
ALTER TABLE "WaMessage" ADD COLUMN     "sourceDocIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
