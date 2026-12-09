# halolidays.com

Family holiday party invite, hosted on GitHub Pages.

- `YYYY/` holds each year's invite (`index.html` + `img/`). Old years stay up at halolidays.com/YYYY/.
- `index.html` at the root is a copy of the current year.

## New year
1. Copy last year's folder: `cp -r 2026 2027`, then edit `2027/index.html` and swap images. 2026 is the Framed Card design.
2. Run `./set-current.sh 2027` to make it the homepage.
3. Commit and push. Pages redeploys in about a minute.

## Domain
GoDaddy DNS for halolidays.com: A records on `@` to 185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153; CNAME `www` to `nickg819.github.io`.
