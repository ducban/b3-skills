# b3-skills

Skill và mod Ban tự viết. Một repo, một nguồn sự thật, chia hai thư mục:

```
b3-skills/
├── skills/   Agent Skills: cài bằng skills.sh, chạy trên mọi agent nó hỗ trợ
├── mods/     mod Claude Code: cài bằng /plugin, chỉ Claude Code chạy được
└── dev/      eval và Vale cho người bảo trì, agent không đọc
```

| Skill (`skills/`) | Làm gì |
|---|---|
| `b3-write-human` | Chặn văn AI ngay lúc viết bản nháp đầu. Cấm khoảng 60 từ business, ép nhịp câu lệch, giữ nguyên lệnh và placeholder, bắt tự soi trước khi xuất. Tiếng Việt có năm tệp tra riêng. Bổ trợ cho [`humanizer`](https://github.com/blader/humanizer), vốn chỉ dọn text đã có. |
| `b3-figure-drawing` | Tám khuôn vẽ hình cho tài liệu bằng `figlib.mjs`: so sánh, quy trình, dãy số, kiến trúc nhiều tầng, đồ thị hai biến, chênh lệch lời khai với số kiểm chứng, mốc thời gian, ma trận kiểu SWOT. SVG cùng khung, cùng kiểu chữ và cùng thang xanh với `b3-chart-drawing` (chung tệp `house.mjs`), trục thật, tự đổi theo nền sáng tối. Chữ trong hình theo luật của `b3-write-human`. |
| `b3-chart-drawing` | Tách ra từ `b3-figure-drawing`, chuyên vẽ biểu đồ khảo sát kiểu exhibit trong báo cáo: thanh trên nền xám, thanh chồng và thanh 100%, thang giảm↔tăng có ô "Don't know" tách riêng, cột đôi, lưới panel nhỏ, heatmap, dot plot, đường xu hướng kèm cột chồng. Chín builder trong `chartlib.mjs`, một thang xanh, tự đổi theo nền sáng tối. Có tiêu đề nêu kết luận, đơn vị, chú thích, nguồn. |
| `b3-code-review` | Một vòng review chỉ ghi thêm vào `CODE-REVIEW.md`: mặc định chỉ xem phần diff từ commit của lần review trước (`full` thì xem cả repo), chỉ đọc entry cuối chứ không đọc lại cả log, đối chiếu từng lỗi còn mở, ghi lỗi mới theo mức nặng kèm `file:line`. Không sửa code. Chuyển từ Procedure CLI sang ngày 13/11/2026, tên cũ `b3awesome-code-review`. |
| `b3-code-fix` | Sửa các lỗi còn mở trong `CODE-REVIEW.md` rồi ghi thêm vào `CODE-FIXED.md`. Chọn được một phần: `#1 #8`, `high`, `status-line`. Việc xóa file hay đổi hành vi thì hỏi trước. Không review. Tên cũ `b3awesome-code-fix`. |

| Mod (`mods/`) | Làm gì |
|---|---|
| `bgh` (B3 Grammar Helper) | Gạch chân lỗi ngữ pháp ngay trong ô prompt khi gõ tiếng Anh, gợi ý hiện mờ ngay sau chữ sai. Harper chạy offline trước, rồi chuỗi OpenRouter → OpenAI → Fireworks → AMD Token Lab → Haiku sửa cách dùng từ. Dải phía trên ô prompt liệt kê từng lỗi kèm nguồn gợi ý, trong khung bo góc tự xuống dòng khi màn hình hẹp. Dòng lệnh shell (`!`) thì để yên. Model nào nhà cung cấp gỡ thì mod tự báo, và đếm tỉ lệ bạn nhận gợi ý theo từng model. `/bgh` mở năm tab: install, settings, providers, debug, help. `n` sang tab sau, `b` về tab trước, Esc hoặc `q` đóng hết. Tab providers bật tắt từng nhà cung cấp, đổi model và thứ tự thử; nhà cung cấp mới thì khai trong file `.env`. Chạy trên Linux, macOS, Windows; khác biệt từng máy ở [README riêng](mods/bgh/README.md). |
| `status-line` | Status line vẽ trong dải phía trên ô prompt, nằm trong khung bo góc: thư mục, model kèm effort, git, các thước context, 5h, 7d và quota theo model. Màn hình hẹp thì bỏ dần thanh vạch, effort, icon theo thứ tự cố định, con số nào cũng giữ, nên đọc được cả trên điện thoại. Có guard giữ `rm -rf`, `git reset --hard`, `git clean`, force push lại, đo thứ sắp mất, và chỉ hỏi khi thật có thứ mất. `/sl` mở pane settings. Gộp từ repo `ducban/sl-mod` ngày 13/11/2026, giữ đủ lịch sử commit, rồi đổi tên từ `sl-mod`. [README riêng](mods/status-line/README.md). |

`b3-write-human` và `b3-figure-drawing` đứng ở hai chặng đầu của một bài viết. `humanizer` và Vale đứng sau.

![Một bài tiếng Việt đi qua bốn chặng: b3-write-human dẫn tay lúc viết nháp, cổng tự soi hỏi ba câu, humanizer soi bản đã xong, Vale đếm lỗi trên 1.000 chữ](docs/figures/fig3-writing-pipeline.svg)

## b3-write-human đọc gì, lúc nào

`SKILL.md` luôn vào ngữ cảnh. Năm tệp tra bên cạnh chỉ đọc khi việc đang viết cần tới, nên lượt viết ngắn không phải trả tiền cho chúng. Eval và Vale chạy ngoài, agent không bao giờ đọc.

![Phần nào của b3-write-human vào ngữ cảnh của agent: SKILL.md luôn nạp, năm tệp tra nạp khi cần, evals và do-luong chạy ngoài ranh giới ngữ cảnh](docs/figures/fig2-what-the-agent-loads.svg)

`van-ngan-tieng-viet.md` lo **văn ngắn có người đọc cụ thể**: chuỗi giao diện và thông báo lỗi, quảng cáo và bài đăng, email việc. Có bảng chọn ngôi xưng, luật cho nút và trạng thái trống, khi nào khuôn PAS hay AIDA hợp và khi nào không cần khuôn, rào bằng chứng cho quảng cáo (không bịa số, không khan hiếm giả), và cách giữ nguyên placeholder kiểu `{name}` hay `{{count}}`. Gộp từ skill `vietnamese-writing` ngày 28/10/2026, chỉ giữ phần skill này chưa có.

`tai-lieu-tieng-viet.md` lo **tài liệu dài bằng tiếng Việt**, từ khoảng một trang trở lên. Luật số một là viết thẳng bằng tiếng Việt chứ không dịch từ bản Anh. Kèm theo là 19 luật kiểm bằng mắt, bảng tiêu đề mục Anh sang Việt, một đoạn mẫu, và vòng tự đọc lại tám câu. Chuẩn rút từ một bài báo hội thảo đã qua bảy vòng sửa và một vòng phản biện.

`thuat-ngu.md` và `bang-tu.md` lo **thuật ngữ nghề: dịch hay giữ nguyên**. Năm cửa ải hỏi theo thứ tự cố định: có ai gõ hay tra đúng chuỗi này không; tiêu chuẩn quốc gia có bản tiếng Việt chưa; nghề đã dùng từ nào chưa; dịch được bằng từ sẵn có không; phải dựng từ mới không. Thêm một phép thử tra ngược cho mọi bản dịch, kể cả bản của tiêu chuẩn, và luật vị trí tiếng Việt trước, tiếng Anh trong ngoặc. Bảng tra ghi từ đã chốt kèm cửa nó dừng: `agent` là "tác tử (agent)" theo TCVN 13902:2023, còn `sandbox`, `compaction`, `front-end` giữ tiếng Anh. Có thêm ba kiểu cửa 2 hụt, kèm luật con mục định nghĩa thắng câu chạy, và luật trật tự từ: danh từ trung tâm đứng đầu. Rút từ nghiên cứu 29/10/2026 trong vault.

`tcvn-13902.md` là bảng 104 cặp thuật ngữ AI Việt - Anh của TCVN 13902:2023 (ISO/IEC 22989:2022), kèm số mục, không chép định nghĩa. Đây là cửa 2 của chuỗi: từ AI nào có trong đó thì viết theo đó, không tự nghĩ bản khác. Đọc từ bản chép chính văn ngày 02/11/2026, thiếu khoảng 19 mục bị cắt.

Chữ trong hình, slide và ô bảng có bốn luật ngắn nằm ngay trong `SKILL.md`: câu có chủ ngữ, đủ dấu, tiêu đề không ghi nháp hay ngày, được bỏ chú tiếng Anh khi đoạn cạnh hình đã chú. `b3-figure-drawing` trỏ sang đó cho mọi nhãn nó vẽ, không giữ bản chép riêng.

## Cài đặt

Skill và mod đi hai đường khác nhau, đừng trộn:

![Ba đường đưa skill và mod từ kho tới máy: skills CLI cho skill, plugin cho mod, bản chép trong NanoClaw](docs/figures/fig1-three-channels.svg)

Skill chỉ cài bằng `skills` CLI, kể cả trên máy chỉ chạy Claude Code: CLI có `claude-code` trong danh sách agent nên tự link vào `~/.claude/skills/`. Marketplace của repo này không còn liệt kê skill. Cài một skill qua cả hai đường thì Claude nạp hai bản cùng tên và không chắc bản nào thắng. Mac vấp đúng chỗ này từ 21/08 tới 29/10/2026, bản plugin kẹt ở 1.1.0 trong khi bản link đã lên 1.5.0.

Mod là hooks module của Claude Code, `skills` CLI không cài được, nên đi đường plugin.

### Đường 1: plugin cho mod

```
/plugin marketplace add ducban/b3-skills
/plugin install bgh@b3-skills
/plugin install status-line@b3-skills
```

Cập nhật trong session:

```
/plugin marketplace update b3-skills
/reload-plugins
```

Hoặc từ terminal, rồi mở session mới:

```bash
claude plugin marketplace update b3-skills
claude plugin update bgh@b3-skills
claude plugin update status-line@b3-skills
```

Máy đang cài `sl-mod` (tên cũ, từ repo `ducban/sl-mod` hay từ b3-skills) thì đổi một lần. Mod tự chép settings cũ sang lần chạy đầu, chi tiết ở [README của status-line](mods/status-line/README.md#install):

```bash
claude plugin uninstall sl-mod@sl-mod        # hoặc sl-mod@b3-skills
claude plugin marketplace remove sl-mod      # chỉ khi máy còn marketplace này
claude plugin install status-line@b3-skills
```

Máy đã cài `b3-write-human@b3-skills` hay `b3-figure-drawing@b3-skills` bằng plugin thì gỡ hai plugin đó, rồi cài lại bằng đường 2.

### Đường 2: skills CLI cho skill

Skill viết theo chuẩn Agent Skills nên mọi agent [skills.sh](https://skills.sh) hỗ trợ đều đọc được: Claude Code, Codex, OpenCode, Cursor, Crush, pi và các agent khác. Cờ `-g` cài cho cả máy:

```bash
npx skills add ducban/b3-skills -g
```

Chỉ lấy vài skill thì thêm `--skill`, ví dụ `--skill b3-code-review --skill b3-code-fix`. Procedure CLI cài hai skill code theo cách này vào từng project, không có `-g`.

CLI tìm thấy cả năm skill trong `skills/`, **chép** chúng về `~/.agents/skills/`, rồi tùy agent mà đọc thẳng hay link vào:

```
~/.agents/skills/b3-write-human/        ← bản chép, không phải symlink vào repo
   đọc thẳng:  Codex, OpenCode, Cursor và các agent đọc .agents/skills
   link tới:   ~/.claude/skills/   ~/.config/crush/skills/   ~/.pi/agent/skills/
~/.agents/.skill-lock.json              ← CLI nhớ nguồn và hash ở đây
```

Bản chép không tự theo repo. Sau mỗi lần push:

```bash
npx skills update
```

Hai chỗ dễ vấp:

- **Chạy từ bên trong một session Claude Code mà quên `-g`.** CLI tự nhận ra đang có agent và cài im lặng vào thư mục hiện tại: `.agents/skills/`, `.claude/skills/` và `skills-lock.json` mọc ngay trong repo. Xóa ba thứ đó đi rồi chạy lại với `-g`. Ngày 29/10/2026 vấp đúng chỗ này.
- **Symlink `~/.agents/skills/b3-write-human` thẳng vào thư mục repo.** Lock của CLI đang quản nhiều skill khác, một mục bị đổi thành symlink là `skills update` báo lệch từ đó về sau. Một cơ chế thôi, `skills update` là đủ.

### Đường 3: bản chép trong NanoClaw

Agent chạy trong container của NanoClaw không đọc được `~/.claude/plugins/` của host, nên repo NanoClaw giữ một bản chép ở `container/skills/b3-write-human/`. **Kho này là nguồn sự thật.** Sửa luật thì sửa ở đây trước, push, rồi chạy bên NanoClaw:

```
python3 scripts/sync-b3-write-human.py
```

Bên đó có hook pre-commit chặn commit khi hai bản lệch nhau, nên quên bước chép là hook bắt ngay.

## Eval

`dev/b3-write-human/evals/` có 18 case cho `claude plugin eval`: giữ lệnh và mã lỗi, giữ placeholder, không bịa số trong quảng cáo, không bỏ từ rào khi sửa câu, bốn case thuật ngữ (agent, sandbox, front-end, compaction), một case chữ trong hình SWOT, và một case bản dịch của chính TCVN 13902:2023 trượt phép thử tra ngược (heteronomy). Case nào có literal thì chấm bằng regex làm sàn. Chất lượng văn chấm bằng LLM.

```bash
claude plugin eval dev/b3-write-human --threshold 0.8 --no-publish
```

Một lượt đủ là 18 case × 3 lần × 2 nhánh. Bộ 12 case đo 29/10/2026 hết 6 USD và 7 phút với `-j 3`. Thử một case trước bằng `--case '06-*' --ablation none`. Kết quả vào `dev/b3-write-human/evals/results/`, đã ignore. Lệnh eval chạy được nhờ `dev/b3-write-human/` là một plugin chỉ dùng để chấm: nó link tới `skills/b3-write-human/`. Chi tiết và các chỗ vấp khi viết grader nằm trong `dev/b3-write-human/evals/README.md`.

## Đo lường

`dev/b3-write-human/do-luong/` là cấu hình Vale soi một tệp `.md` tiếng Việt có sẵn theo đúng luật của skill: từ sáo, cấu trúc dịch, bản dịch thuật ngữ đã loại, từ tiếng Anh đứng trơn. Nó trả về số lỗi trên 1.000 chữ. Khác eval ở chỗ nó chạy trên bài đã viết, không tốn tiền, và chỉ bắt được bề mặt. Bài hội thảo làm mốc chuẩn đo 02/11/2026 được 0,3 lỗi/1.000 chữ, trong đó một lỗi thật.

```bash
brew install vale
python3 dev/b3-write-human/do-luong/do.py bai.md
```

## Hình trong tài liệu này

Ba hình ở trên và một hình trong `dev/b3-write-human/do-luong/README.md` do `b3-figure-drawing` vẽ từ script `docs/figures/draw.mjs`, import `figlib.mjs` ngay trong repo. Sửa nội dung thì sửa script rồi vẽ lại, đừng sửa SVG:

```bash
node docs/figures/draw.mjs
```

## Giấy phép

MIT.
