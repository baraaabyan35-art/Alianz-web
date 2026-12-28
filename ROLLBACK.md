# Rollback Procedure — PT Alianz Teknologi Mandiri

## 1. Before Every Production Release

Always back up the currently live document root before uploading a new `dist/` build:

```bash
# Example on Linux/cPanel SSH
tar -czf ~/backups/alianzteknologi-$(date +%Y%m%d-%H%M%S).tar.gz -C /var/www/alianzteknologi.com dist
```

Keep at least the last 3 verified release archives outside the public web root.

## 2. Immediate Hosting Rollback

If a production issue is detected after uploading a new release:

1. Move or clear the broken release directory.
2. Restore the previous verified backup archive into the document root:
   ```bash
   tar -xzf ~/backups/alianzteknologi-<LAST_GOOD_TIMESTAMP>.tar.gz -C /var/www/alianzteknologi.com
   ```
3. Purge any CDN or reverse-proxy cache if applicable.
4. Verify `/`, `/services`, `/about`, `/contact`, `/privacy-policy`, and `/404.html` return expected responses.

## 3. Git Repository Rollback

To revert the repository to a known-good commit without rewriting shared history:

```bash
git log --oneline -n 10
git revert <bad-commit-hash>
npm run build
git push origin main
```
