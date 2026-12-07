-- 0021: anexos aceitam vídeo; limite do bucket sobe de 10 MB para 50 MB (máximo do plano Free)

update storage.buckets set file_size_limit = 52428800 where id = 'attachments';
