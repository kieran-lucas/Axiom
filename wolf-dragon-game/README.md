# SILVERFANG: LUNA DRAGON — Sói Xám & Ngân Long (AAA Edition)

Game hành động đối kháng 2D + WebGL2 độc lập nằm trong thư mục con `wolf-dragon-game/`, điều khiển nhân vật **Sói Xám võ sĩ** với bộ chiêu thức liên hoàn mặt đất / không trung / phản đòn / làm chậm thời gian và triệu hồi **Ngân Long (Rồng Bạc 64 đốt xương sống GPU WebGL2)**.

## Cách chạy

```bash
cd wolf-dragon-game
pnpm install
pnpm dev
```

Mở trình duyệt tại `http://localhost:5179`.

## Hệ thống chiêu thức & Điều khiển

- `A` / `D` hoặc `←` / `→`: Chạy (có bụi trượt xoay người & đàn hồi lò xo)
- `W` / `↑` / `Space`: Nhảy / Nhảy đúp (có Coyote Time & Input Buffer 140ms)
- `J` / `Z` / `Chuột trái` (mặt đất): **Ngân Quyền 5 Chiêu Liên Hoàn** (*Ngân Quyền → Tả Hồi Xung Quyền → Bạo Vũ Liên Hoàn đa nắm đấm ảo ảnh → Thăng Long Thượng Câu → Phá Nguyệt Trọng Quyền* zoom camera + speedlines + nảy tường)
- `J` (trên không): **Không Trung Liên Kích 3 Chiêu** (treo không nối combo)
- `S + J` / `↓ + J` (trên không): **Thiên Lang Trụy Kích** (lao thiên thạch nứt đất, đá văng + hất tung diện rộng)
- `L` / `X` / `Chuột phải`: **Lang Trảo Xung Kích** (lướt đấm siêu tốc xuyên mục tiêu)
- `E`: **Ngân Thuẫn Phản Đòn** — canh đúng tia chớp đỏ `✦` của địch để kích hoạt **Phản Đòn Hoàn Hảo** (+10 HP, +22% Long Hồn, làm choáng toàn bộ địch gần)
- `Shift` / `K` / `C`: **Lướt Né Hủy Chiêu** — hủy tức thì mọi độ trễ đòn; lướt sát đòn địch kích hoạt **Lướt Tránh Hoàn Hảo** (làm chậm thời gian Witch-Time +25% Long Hồn)
- `R` / `Q` hoặc nút **TRIỆU HỒI NGÂN LONG**: Sói hú gọi **Bão Trăng WebGL2 + Pháp Trận 2 tầng + Rồng Bạc 64 đốt** phun Ngân Nguyệt Plasma, giáng sấm sét toàn sân, lướt càn quét rồi hộ vệ 8 giây bắn thương bạc tự đuổi theo từng cú đấm!
- `Esc`: Mở **Bảng Chiêu Thức & Tạm Dừng** · `F`: Toàn màn hình
