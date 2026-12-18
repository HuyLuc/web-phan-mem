export const stories = [
  {
    slug: 'doi-ten-tep-hang-loat', category: 'Tổ chức tệp',
    title: 'Cách đặt tên tệp để tìm lại sau nhiều tháng',
    description: 'Tạo quy tắc đặt tên bằng ngày, dự án và phiên bản. Thử với một thư mục nhỏ trước khi đổi tên hàng loạt.',
    intro: 'Bạn nhận ba tệp “bao-cao-moi”, “bao-cao-moi-nhat” và “bao-cao-chot”. Nếu ngày mai cần gửi đúng bản khách hàng đã duyệt, bạn sẽ mở tệp nào? Một quy tắc tên tệp tốt giúp trả lời ngay trong danh sách thư mục.',
    sections: [
      ['Bắt đầu từ cách bạn tìm tệp', 'Nếu thường tìm theo thời gian, đặt ngày ở đầu theo thứ tự năm, tháng, ngày. Ví dụ 2026-12-03_hoa-don_giay-in.pdf. Nếu thường mở theo khách hàng, đặt mỗi khách hàng trong một thư mục rồi dùng ngày ở đầu tên tệp bên trong.'],
      ['Chọn một mẫu cho cả nhóm', 'Với tài liệu cần duyệt nhiều vòng, thử mẫu ngay_du-an_noi-dung_phien-ban. Chẳng hạn 2026-12-03_sen-xanh_bao-gia_v03.xlsx. Dùng v01, v02 cho đến v10 để danh sách sắp xếp theo tên vẫn dễ theo dõi. Thống nhất khi nào thêm chữ da-duyet và ai chịu trách nhiệm đánh dấu.'],
      ['Thử với mười bản sao', 'Tạo một thư mục thử và sao chép vào đó mười tệp, gồm cả tệp trùng tên từ hai thư mục khác nhau. Lập hai cột tên cũ và tên mới. Nếu hai dòng cho cùng một kết quả, thêm số thứ tự hoặc nội dung phân biệt. Giữ nguyên đuôi tệp như .xlsx hay .jpg.'],
      ['Kiểm tra trước khi áp dụng', 'Sắp xếp theo tên, mở vài tệp và thử tìm bằng từ khóa bạn hay nhớ nhất. Nếu tài liệu được liên kết trong bảng tính hoặc phần mềm khác, kiểm tra lại liên kết sau khi đổi tên. Giữ bảng đối chiếu và bản gốc cho đến khi xác nhận xong.'],
    ],
  },
  {
    slug: 'nen-anh-de-gui', category: 'Xử lý ảnh',
    title: 'Nén ảnh để gửi mà vẫn đọc rõ chữ',
    description: 'Phân biệt ảnh chụp và ảnh màn hình, chọn định dạng phù hợp và kiểm tra chất lượng trước khi gửi cả thư mục.',
    intro: 'Một ảnh chụp sản phẩm và một ảnh màn hình bảng tính có thể cùng dung lượng nhưng cần cách xử lý khác nhau. Hãy bắt đầu bằng câu hỏi người nhận cần nhìn thấy chi tiết nào.',
    sections: [
      ['Tách ảnh theo mục đích', 'Với ảnh chụp có nhiều sắc độ, thử xuất JPEG ở chất lượng vừa phải. Với ảnh giao diện nhiều chữ nhỏ hoặc nét mảnh, thử PNG trước để giữ đường viền rõ. Luôn làm việc trên bản sao, nhất là khi chỉ có một tệp gốc.'],
      ['Cắt phần thừa trước khi thu nhỏ', 'Ví dụ bạn muốn gửi hướng dẫn bấm một nút trong bảng điều khiển. Hãy cắt vùng có nút, tên mục và một chút bối cảnh thay vì thu nhỏ toàn bộ màn hình. Kiểm tra xem ảnh còn chứa thông tin cá nhân ngoài ý muốn hay không.'],
      ['Thử đúng kích thước người nhận sẽ xem', 'Mở ảnh đã xuất trên điện thoại và kiểm tra hàng chữ nhỏ nhất. Nếu người nhận cần phóng to, xem thêm ở kích thước gốc. Khi chữ bị nhòe, quay lại bản gốc rồi giảm mức nén hoặc xuất ảnh rộng hơn.'],
      ['Tính giới hạn cho cả bộ ảnh', 'Nếu biểu mẫu cho phép tổng cộng 10 MB với 8 ảnh, mức trung bình tối đa là 1,25 MB mỗi ảnh. Bạn có thể dành nhiều dung lượng hơn cho ảnh có chi tiết nhỏ. Kiểm tra tổng kích thước thực tế của các tệp sau khi xuất.'],
    ],
  },
  {
    slug: 'chon-goi-ban-quyen', category: 'Chọn phần mềm',
    title: 'Chọn gói bản quyền theo số máy và thời gian dùng',
    description: 'Ước tính chi phí cho một dự án ngắn, kiểm tra giới hạn thiết bị và chuẩn bị trước khi đổi máy tính.',
    intro: 'Bạn làm một dự án trong ba tháng, dùng máy bàn ở cơ quan và laptop khi di chuyển. Trước khi so giá, hãy xác định cả hai máy có cần kích hoạt cùng lúc không.',
    sections: [
      ['Đếm thiết bị cần kích hoạt', 'Ghi lại hệ điều hành và kiến trúc của mỗi máy. Kiểm tra phần mềm có bộ cài phù hợp cho từng máy. Nếu gói chỉ cho phép một thiết bị, tìm hiểu cách gỡ kích hoạt và giới hạn chuyển máy trước khi mua.'],
      ['So sánh trên cùng một khoảng thời gian', 'Ví dụ minh họa, một gói 30 ngày giá 60.000 đồng sẽ tốn 180.000 đồng cho 90 ngày. Gói một năm giá 480.000 đồng chỉ bắt đầu có lợi hơn sau tám kỳ 30 ngày với cùng quyền sử dụng. Đây là ví dụ tính toán, không phải bảng giá NOVIX.'],
      ['Đọc kỹ phạm vi cập nhật', 'Quyền sử dụng một phiên bản và quyền nâng cấp lên phiên bản mới có thể có thời hạn khác nhau. Tìm thông tin về cập nhật, hỗ trợ kỹ thuật và kết nối mạng trong mô tả của từng sản phẩm.'],
      ['Chuẩn bị trước khi đổi máy', 'Kiểm tra bạn còn đăng nhập được vào tài khoản mua hàng và truy cập được email đăng ký. Sao lưu dữ liệu làm việc, xem cách chuyển giấy phép và chỉ gỡ máy cũ khi đã sẵn sàng chuyển sang máy mới.'],
    ],
  },
]

export const editorialPaths = ['/gioi-thieu', '/blog', ...stories.map(s => '/blog/' + s.slug)]

// Inline artwork keeps the static blog pages self-contained during prerendering.
function StoryArt({ slug }: { slug: string }) {
  return <svg className="story-art" viewBox="0 0 300 146" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
    <g opacity=".2"><circle cx="150" cy="73" r="62" /><circle cx="150" cy="73" r="84" />
      <path d="M46 45h10m-5-5v10m190 48h10m-5-5v10M64 105h4m165-70h4" /></g>
    {slug === 'doi-ten-tep-hang-loat' ? <g>
      <path fill="currentColor" d="M93 107V39q0-6 6-6h32l11 12h56q7 0 7 7v55Z" />
      <rect x="114" y="30" width="76" height="65" rx="5" fill="white" transform="rotate(9 152 63)" />
      <path d="M126 42l41 6m-43 4 30 5" />
      <path d="M93 108l-6-40q-1-6 6-6h113q7 0 6 6l-7 40q-1 6-7 6h-98q-6 0-7-6Z" fill="white" />
      <path d="M109 80h36m-36 9h21" strokeWidth="4" />
    </g> : slug === 'nen-anh-de-gui' ? <g>
      <rect x="96" y="34" width="108" height="78" rx="8" fill="currentColor" transform="rotate(-11 150 73)" />
      <g transform="rotate(7 150 73)"><rect x="100" y="33" width="108" height="78" rx="8" fill="white" />
        <circle cx="176" cy="53" r="8" fill="currentColor" />
        <path d="M110 99l28-39 22 26 13-13 25 26Z" fill="currentColor" />
      </g>
    </g> : <g>
      <rect x="91" y="34" width="116" height="72" rx="8" fill="white" />
      <path d="M81 108h136l-7 7H88Z" fill="currentColor" />
      <path d="M149 22l34 13v25q0 25-34 40-34-15-34-40V35Z" fill="currentColor" />
      <path d="M134 59l10 10 21-23" stroke="white" strokeWidth="6" />
    </g>}
  </svg>
}

export function Editorial({ path }: { path: string }) {
  if (path === '/gioi-thieu') return <article className="public-page" id="danh-muc">
    <header className="about-cover public-panel">
      <div>
        <small>Giới thiệu NOVIX</small>
        <h1>Phần mềm cho việc bạn làm mỗi ngày<span>.</span></h1>
        <p>NOVIX là cửa hàng phần mềm máy tính bằng tiếng Việt. Chúng mình đang chuẩn bị những ứng dụng đầu tiên và muốn bắt đầu từ những việc bạn phải lặp lại mỗi ngày.</p>
        <div className="public-actions"><a className="btn-primary" href="/y-tuong">Góp ý phần mềm</a><a className="btn-secondary" href="/nhan-tin">Nhận tin ra mắt</a></div>
      </div>
      <div className="about-art" aria-hidden="true" />
    </header>
    <div className="public-grid">
      <section className="public-panel"><small>01</small><h2>Từ một việc nhỏ đến một công cụ hữu ích</h2><p>Đổi tên cả thư mục, nén ảnh để gửi hay tìm lại một tài liệu đều có thể mất nhiều thời gian. Bạn có thể mô tả công việc đó trong mục Ý tưởng. NOVIX xem xét đề xuất trước khi công khai và dùng kết quả bình chọn để chọn vấn đề cần ưu tiên.</p></section>
      <section className="public-panel"><small>02</small><h2>Một nơi quản lý phần mềm</h2><p>Khi có sản phẩm, bạn có thể kiểm tra bộ cài, thời hạn và số thiết bị của từng gói trước khi mua. Trong tài khoản, bạn có thể xem lại đơn hàng, quản lý bản quyền và gửi yêu cầu hỗ trợ.</p></section>
      <section className="public-panel"><small>03</small><h2>Góp ý và liên hệ</h2><p>Gửi đề xuất mà không cần tài khoản tại <a href="/y-tuong">bảng ý tưởng</a>. Với vấn đề về tài khoản hoặc giao dịch, hãy dùng <a href="/ho-tro">trung tâm hỗ trợ</a> để trao đổi riêng.</p></section>
    </div>
  </article>
  if (path === '/blog') return <div className="public-page" id="danh-muc">
    <header className="public-heading"><small>Blog NOVIX</small><h1>Góc thực hành</h1>
      <p>Những hướng dẫn ngắn giúp bạn tổ chức công việc và chọn phần mềm phù hợp.</p>
    </header>
    <div className="public-grid">{stories.map(story => <a className="public-panel story-card" key={story.slug} href={'/blog/' + story.slug}>
      <StoryArt slug={story.slug} />
      <small>{story.category}</small><h2>{story.title}</h2><p>{story.description}</p>
      <span>Đọc bài viết →</span>
    </a>)}</div>
  </div>
  const index = stories.findIndex(s => path === '/blog/' + s.slug)
  const story = stories[index]
  const next = stories[(index + 1) % stories.length]
  return <article className="public-page reading-layout" id="danh-muc">
    <nav className="public-panel reading-nav" aria-label="Mục lục bài viết">
      <a href="/blog">← Blog NOVIX</a>
      {story.sections.map(([heading], i) => <a key={heading} href={'#phan-' + i}>{heading}</a>)}
    </nav>
    <div className="public-panel reading-body">
      <small>{story.category}</small><h1>{story.title}</h1><p className="reading-intro">{story.intro}</p>
      {story.sections.map(([heading, content], i) => <section id={'phan-' + i} key={heading}><h2>{heading}</h2><p>{content}</p></section>)}
      <aside className="reading-more"><a href="/y-tuong">Góp ý công cụ bạn cần →</a>
        <a href={'/blog/' + next.slug}>Đọc tiếp · {next.title} →</a></aside>
    </div>
  </article>
}
