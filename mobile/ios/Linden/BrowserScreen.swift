import SwiftUI
import UIKit
import WebKit

private struct LindenStoredPage: Decodable {
    let title: String
    let url: String
    let timestamp: UInt64
}

private struct LindenNewsStory: Codable {
    let category: String
    let label: String
    let title: String
    let description: String
    let link: String
    let date: String
    let image: String
    let publishedAt: TimeInterval
}

private struct LindenNewsFeed {
    let category: String
    let label: String
    let url: URL
}

private final class LindenRSSParser: NSObject, XMLParserDelegate {
    private let category: String
    private let label: String
    private let data: Data
    private var currentStory: LindenRSSDraft?
    private var activeField: String?
    private var fieldText = ""
    private(set) var stories: [LindenNewsStory] = []

    init(data: Data, category: String, label: String) {
        self.data = data
        self.category = category
        self.label = label
    }

    func parse() -> [LindenNewsStory] {
        let parser = XMLParser(data: data)
        parser.delegate = self
        parser.shouldResolveExternalEntities = false
        guard parser.parse() else { return [] }
        return stories
    }

    func parser(
        _ parser: XMLParser,
        didStartElement elementName: String,
        namespaceURI: String?,
        qualifiedName qName: String?,
        attributes attributeDict: [String: String] = [:]
    ) {
        let name = elementName.lowercased().split(separator: ":").last.map(String.init) ?? elementName.lowercased()
        if name == "item" {
            currentStory = LindenRSSDraft()
            activeField = nil
            fieldText = ""
            return
        }
        guard currentStory != nil else { return }

        if ["title", "description", "link", "pubdate"].contains(name) {
            activeField = name
            fieldText = ""
        } else if ["thumbnail", "content", "enclosure"].contains(name),
                  let candidate = attributeDict["url"] ?? attributeDict["href"],
                  Self.isHTTPS(candidate),
                  currentStory?.image.isEmpty == true {
            currentStory?.image = candidate
        }
    }

    func parser(_ parser: XMLParser, foundCharacters string: String) {
        guard activeField != nil else { return }
        fieldText.append(string)
        if fieldText.count > 12_000 {
            fieldText = String(fieldText.prefix(12_000))
        }
    }

    func parser(_ parser: XMLParser, foundCDATA CDATABlock: Data) {
        guard activeField != nil, let value = String(data: CDATABlock, encoding: .utf8) else { return }
        fieldText.append(value)
        if fieldText.count > 12_000 {
            fieldText = String(fieldText.prefix(12_000))
        }
    }

    func parser(
        _ parser: XMLParser,
        didEndElement elementName: String,
        namespaceURI: String?,
        qualifiedName qName: String?
    ) {
        let name = elementName.lowercased().split(separator: ":").last.map(String.init) ?? elementName.lowercased()
        if let activeField, name == activeField, var draft = currentStory {
            let value = fieldText.trimmingCharacters(in: .whitespacesAndNewlines)
            switch activeField {
            case "title": draft.title = value
            case "description": draft.description = value
            case "link": draft.link = value
            case "pubdate": draft.rawDate = value
            default: break
            }
            currentStory = draft
            self.activeField = nil
            fieldText = ""
        }

        guard name == "item", let draft = currentStory else { return }
        currentStory = nil
        guard !draft.title.isEmpty, Self.isHTTPS(draft.link) else { return }
        let date = Self.displayDate(draft.rawDate)
        stories.append(LindenNewsStory(
            category: category,
            label: label,
            title: draft.title,
            description: draft.description,
            link: draft.link,
            date: date.label,
            image: draft.image,
            publishedAt: date.timestamp
        ))
    }

    private static func isHTTPS(_ value: String) -> Bool {
        guard let url = URL(string: value),
              url.scheme?.lowercased() == "https",
              url.host != nil,
              url.user == nil,
              url.password == nil else { return false }
        return true
    }

    private static func displayDate(_ rawValue: String) -> (label: String, timestamp: TimeInterval) {
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(secondsFromGMT: 0)
        for pattern in [
            "EEE, dd MMM yyyy HH:mm:ss zzz",
            "EEE, d MMM yyyy HH:mm:ss zzz",
            "yyyy-MM-dd'T'HH:mm:ssZ"
        ] {
            parser.dateFormat = pattern
            if let date = parser.date(from: rawValue) {
                let display = DateFormatter()
                display.locale = Locale(identifier: "es_MX")
                display.timeZone = TimeZone.current
                display.dateFormat = "d MMM"
                return (display.string(from: date), date.timeIntervalSince1970)
            }
        }
        return ("", 0)
    }
}

private struct LindenRSSDraft {
    var title = ""
    var description = ""
    var link = ""
    var rawDate = ""
    var image = ""
}

struct BrowserScreen: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> LindenBrowserController {
        LindenBrowserController()
    }

    func updateUIViewController(_ controller: LindenBrowserController, context: Context) {}
}

final class LindenBrowserController: UIViewController, UITextFieldDelegate {
    private let addressField = UITextField()
    private let webView = WKWebView(frame: .zero)
    private let pageContainer = UIView()
    private let header = UIView()
    private let controls = UIStackView()
    private let progressView = UIProgressView(progressViewStyle: .default)
    private var backButton: UIButton?
    private var forwardButton: UIButton?
    private var progressObservation: NSKeyValueObservation?
    private let background = UIColor(red: 16.0 / 255.0, green: 17.0 / 255.0, blue: 19.0 / 255.0, alpha: 1)
    private let surface = UIColor(red: 28.0 / 255.0, green: 30.0 / 255.0, blue: 33.0 / 255.0, alpha: 1)
    private let brass = UIColor(red: 214.0 / 255.0, green: 196.0 / 255.0, blue: 155.0 / 255.0, alpha: 1)
    private var currentQuery = ""
    private var isShowingSearch = true
    private var searchTask: URLSessionDataTask?
    private var searchRequestID = 0

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = background
        configureWebView()
        buildBrowserChrome()
        observePageProgress()
        performSearch(query: "")
    }

    private func configureWebView() {
        webView.allowsBackForwardNavigationGestures = true
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = background
        webView.scrollView.backgroundColor = background
        webView.scrollView.contentInsetAdjustmentBehavior = .never
    }

    private func observePageProgress() {
        progressView.progressTintColor = brass
        progressView.trackTintColor = UIColor(white: 1, alpha: 0.06)
        progressView.alpha = 0
        progressObservation = webView.observe(\.estimatedProgress, options: [.new]) { [weak self] webView, _ in
            DispatchQueue.main.async {
                guard let self else { return }
                self.progressView.progress = Float(webView.estimatedProgress)
                self.progressView.alpha = webView.estimatedProgress >= 1 ? 0 : 1
            }
        }
    }

    private func buildBrowserChrome() {
        pageContainer.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(pageContainer)

        NSLayoutConstraint.activate([
            pageContainer.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            pageContainer.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -6),
            pageContainer.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            pageContainer.widthAnchor.constraint(equalTo: view.safeAreaLayoutGuide.widthAnchor, constant: -28).withPriority(.defaultHigh),
            pageContainer.widthAnchor.constraint(lessThanOrEqualToConstant: 1120),
            pageContainer.leadingAnchor.constraint(greaterThanOrEqualTo: view.leadingAnchor, constant: 14),
            pageContainer.trailingAnchor.constraint(lessThanOrEqualTo: view.trailingAnchor, constant: -14)
        ])

        header.backgroundColor = UIColor(red: 21.0 / 255.0, green: 22.0 / 255.0, blue: 25.0 / 255.0, alpha: 1)
        header.layer.cornerRadius = 16
        header.layer.borderWidth = 1
        header.layer.borderColor = UIColor(white: 1, alpha: 0.07).cgColor
        header.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(header)

        let mark = UIImageView(image: UIImage(named: "LindenMark") ?? UIImage(systemName: "drop.fill"))
        mark.contentMode = .scaleAspectFit
        mark.tintColor = brass
        mark.accessibilityLabel = "Linden"
        mark.translatesAutoresizingMaskIntoConstraints = false

        let name = UILabel()
        name.text = "LINDEN"
        name.textColor = brass
        name.font = .systemFont(ofSize: 13, weight: .semibold)
        name.textAlignment = .left

        let subtitle = UILabel()
        subtitle.text = "NAVEGADOR"
        subtitle.textColor = UIColor(red: 151.0 / 255.0, green: 139.0 / 255.0, blue: 115.0 / 255.0, alpha: 1)
        subtitle.font = .systemFont(ofSize: 9, weight: .medium)
        subtitle.textAlignment = .left

        let brandLabels = UIStackView(arrangedSubviews: [name, subtitle])
        brandLabels.axis = .vertical
        brandLabels.spacing = 2
        brandLabels.alignment = .leading

        let brand = UIStackView(arrangedSubviews: [mark, brandLabels])
        brand.axis = .horizontal
        brand.spacing = 10
        brand.alignment = .center
        brand.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(brand)

        addressField.delegate = self
        addressField.autocapitalizationType = .none
        addressField.autocorrectionType = .no
        addressField.spellCheckingType = .no
        addressField.keyboardType = .webSearch
        addressField.returnKeyType = .search
        addressField.textColor = .white
        addressField.tintColor = brass
        addressField.font = .systemFont(ofSize: 15)
        addressField.placeholder = "Buscar o escribir una dirección"
        addressField.backgroundColor = surface
        addressField.layer.cornerRadius = 11
        addressField.layer.borderWidth = 1
        addressField.layer.borderColor = UIColor(white: 1, alpha: 0.10).cgColor
        addressField.clearButtonMode = .whileEditing
        addressField.translatesAutoresizingMaskIntoConstraints = false
        addressField.setLeftPadding(13)

        let go = UIButton(type: .system)
        go.setTitle("Buscar", for: .normal)
        go.setTitleColor(UIColor(red: 25.0 / 255.0, green: 21.0 / 255.0, blue: 15.0 / 255.0, alpha: 1), for: .normal)
        go.titleLabel?.font = .systemFont(ofSize: 14, weight: .semibold)
        go.backgroundColor = brass
        go.layer.cornerRadius = 11
        go.addTarget(self, action: #selector(loadAddress), for: .touchUpInside)

        let addressRow = UIStackView(arrangedSubviews: [addressField, go])
        addressRow.axis = .horizontal
        addressRow.spacing = 9
        addressRow.alignment = .fill
        addressRow.translatesAutoresizingMaskIntoConstraints = false
        header.addSubview(addressRow)

        webView.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(webView)
        progressView.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(progressView)

        let home = makeButton("house", label: "Inicio", action: #selector(goHome))
        let back = makeButton("chevron.left", label: "Atrás", action: #selector(goBack))
        let forward = makeButton("chevron.right", label: "Adelante", action: #selector(goForward))
        let refresh = makeButton("arrow.clockwise", label: "Recargar", action: #selector(reloadPage))
        let more = makeMoreButton()
        backButton = back
        forwardButton = forward
        controls.addArrangedSubview(home)
        controls.addArrangedSubview(back)
        controls.addArrangedSubview(forward)
        controls.addArrangedSubview(refresh)
        controls.addArrangedSubview(more)
        controls.axis = .horizontal
        controls.distribution = .fillEqually
        controls.spacing = 10
        controls.translatesAutoresizingMaskIntoConstraints = false
        pageContainer.addSubview(controls)

        NSLayoutConstraint.activate([
            header.topAnchor.constraint(equalTo: pageContainer.topAnchor),
            header.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            header.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            header.heightAnchor.constraint(equalToConstant: 112),

            brand.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 16),
            brand.topAnchor.constraint(equalTo: header.topAnchor, constant: 10),
            mark.widthAnchor.constraint(equalToConstant: 31),
            mark.heightAnchor.constraint(equalToConstant: 37),

            addressRow.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 14),
            addressRow.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -14),
            addressRow.topAnchor.constraint(equalTo: brand.bottomAnchor, constant: 8),
            addressRow.heightAnchor.constraint(equalToConstant: 48),
            go.widthAnchor.constraint(equalToConstant: 84),

            progressView.topAnchor.constraint(equalTo: header.bottomAnchor, constant: 1),
            progressView.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            progressView.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            progressView.heightAnchor.constraint(equalToConstant: 2),

            webView.topAnchor.constraint(equalTo: progressView.bottomAnchor, constant: 8),
            webView.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: controls.topAnchor, constant: -12),

            controls.leadingAnchor.constraint(equalTo: pageContainer.leadingAnchor),
            controls.trailingAnchor.constraint(equalTo: pageContainer.trailingAnchor),
            controls.bottomAnchor.constraint(equalTo: pageContainer.bottomAnchor),
            controls.heightAnchor.constraint(equalToConstant: 48)
        ])
    }

    private func makeMoreButton() -> UIButton {
        let button = makeButton("ellipsis", label: "Más", action: #selector(reloadPage))
        button.menu = UIMenu(children: [
            UIAction(title: "Guardar marcador", image: UIImage(systemName: "bookmark")) { [weak self] _ in
                self?.saveCurrentBookmark()
            },
            UIAction(title: "Marcadores", image: UIImage(systemName: "book")) { [weak self] _ in
                self?.showBookmarks()
            },
            UIAction(title: "Historial", image: UIImage(systemName: "clock.arrow.circlepath")) { [weak self] _ in
                self?.showHistory()
            },
            UIAction(title: "Compartir", image: UIImage(systemName: "square.and.arrow.up")) { [weak self] _ in
                self?.sharePage()
            }
        ])
        button.showsMenuAsPrimaryAction = true
        return button
    }

    private func makeButton(_ symbol: String, label: String, action: Selector) -> UIButton {
        let button = UIButton(type: .system)
        button.setImage(UIImage(systemName: symbol), for: .normal)
        button.tintColor = brass
        button.accessibilityLabel = label
        button.backgroundColor = surface
        button.layer.cornerRadius = 11
        button.layer.borderWidth = 1
        button.layer.borderColor = UIColor(white: 1, alpha: 0.08).cgColor
        button.addTarget(self, action: action, for: .touchUpInside)
        return button
    }

    @objc private func loadAddress() {
        guard let text = addressField.text,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return
        }

        let resolved = text.withCString { input -> String in
            guard let value = linden_resolve_input(input) else {
                return Self.searchBaseURL.absoluteString
            }
            defer { linden_string_free(value) }
            return String(cString: value)
        }

        guard let url = URL(string: resolved) else { return }
        if Self.isSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            performSearch(query: query)
        } else {
            isShowingSearch = false
            addressField.text = resolved
            webView.load(URLRequest(url: url))
        }
        addressField.resignFirstResponder()
    }

    private func performSearch(query rawQuery: String) {
        let query = String(rawQuery.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))
        currentQuery = query
        isShowingSearch = true
        searchRequestID += 1
        let requestID = searchRequestID
        searchTask?.cancel()
        addressField.text = query

        guard !query.isEmpty else {
            loadHome()
            return
        }

        var components = URLComponents(string: Self.searchAPIURL)!
        components.queryItems = [
            URLQueryItem(name: "action", value: "query"),
            URLQueryItem(name: "list", value: "search"),
            URLQueryItem(name: "srsearch", value: query),
            URLQueryItem(name: "srlimit", value: "16"),
            URLQueryItem(name: "format", value: "json"),
            URLQueryItem(name: "formatversion", value: "2"),
            URLQueryItem(name: "utf8", value: "1"),
            URLQueryItem(name: "origin", value: "*")
        ]
        guard let url = components.url else {
            let html = renderSearchHTML(query: query, providerJSON: "")
            webView.loadHTMLString(html, baseURL: Self.searchBaseURL)
            return
        }

        var request = URLRequest(url: url, timeoutInterval: 15)
        request.setValue(
            "LindenBrowser/0.3 (iOS; WebKit)",
            forHTTPHeaderField: "User-Agent"
        )
        request.setValue("application/json", forHTTPHeaderField: "Accept")

        searchTask = URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            let providerJSON: String
            if error == nil, (200..<300).contains(status), let data, data.count <= Self.maxProviderBytes {
                providerJSON = String(data: data, encoding: .utf8) ?? ""
            } else {
                NSLog("Linden Search request failed: %@ (HTTP %ld)", error?.localizedDescription ?? "invalid response", status)
                providerJSON = ""
            }

            let html = self?.renderSearchHTML(query: query, providerJSON: providerJSON) ?? ""
            DispatchQueue.main.async {
                guard let self, self.searchRequestID == requestID,
                      !self.isBeingDismissed, self.viewIfLoaded?.window != nil else { return }
                self.webView.loadHTMLString(html, baseURL: Self.searchBaseURL)
            }
        }
        searchTask?.resume()
    }

    private func loadHome() {
        currentQuery = ""
        isShowingSearch = true
        searchRequestID += 1
        let requestID = searchRequestID
        searchTask?.cancel()
        searchTask = nil
        addressField.text = ""

        let loadingPayload = homePayloadJSON(stories: [], loading: true)
        webView.loadHTMLString(
            renderSearchHTML(query: "", providerJSON: loadingPayload),
            baseURL: Self.searchBaseURL
        )

        Task { [weak self] in
            let stories = await Self.fetchNewsStories()
            guard let self else { return }
            let payload = self.homePayloadJSON(stories: stories, loading: false)
            let html = self.renderSearchHTML(query: "", providerJSON: payload)
            await MainActor.run {
                guard self.searchRequestID == requestID,
                      !self.isBeingDismissed,
                      self.viewIfLoaded?.window != nil else { return }
                self.webView.loadHTMLString(html, baseURL: Self.searchBaseURL)
            }
        }
    }

    private func homePayloadJSON(stories: [LindenNewsStory], loading: Bool) -> String {
        var recentSites: [[String: String]] = []
        var visitedHosts = Set<String>()
        for entry in (historyEntries() ?? []) {
            guard let url = URL(string: entry.url),
                  ["http", "https"].contains(url.scheme?.lowercased() ?? ""),
                  !Self.isSearchURL(url),
                  let host = url.host?.lowercased(),
                  !visitedHosts.contains(host) else { continue }
            visitedHosts.insert(host)
            recentSites.append([
                "title": host.replacingOccurrences(of: "www.", with: ""),
                "url": url.absoluteString
            ])
            if recentSites.count >= 6 { break }
        }

        let payload: [String: Any] = [
            "loading": loading,
            "stories": stories.map { story in
                [
                    "category": story.category,
                    "label": story.label,
                    "title": story.title,
                    "description": story.description,
                    "link": story.link,
                    "date": story.date,
                    "image": story.image,
                    "publishedAt": story.publishedAt
                ] as [String: Any]
            },
            "recentSites": recentSites
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]),
              let json = String(data: data, encoding: .utf8) else {
            return #"{"loading":false,"stories":[],"recentSites":[]}"#
        }
        return json
    }

    private static func fetchNewsStories() async -> [LindenNewsStory] {
        let feeds = [
            LindenNewsFeed(category: "world", label: "Actualidad", url: URL(string: "https://feeds.bbci.co.uk/news/world/rss.xml")!),
            LindenNewsFeed(category: "sport", label: "Deportes", url: URL(string: "https://feeds.bbci.co.uk/sport/rss.xml")!),
            LindenNewsFeed(category: "business", label: "Finanzas", url: URL(string: "https://feeds.bbci.co.uk/news/business/rss.xml")!),
            LindenNewsFeed(category: "entertainment", label: "Entretenimiento", url: URL(string: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml")!),
            LindenNewsFeed(category: "technology", label: "Tecnología", url: URL(string: "https://feeds.bbci.co.uk/news/technology/rss.xml")!)
        ]

        let collected = await withTaskGroup(of: [LindenNewsStory].self) { group in
            for feed in feeds {
                group.addTask {
                    await fetchNewsFeed(feed)
                }
            }
            var stories: [LindenNewsStory] = []
            for await feedStories in group {
                stories.append(contentsOf: feedStories)
            }
            return stories
        }
        return Array(collected.sorted { $0.publishedAt > $1.publishedAt }.prefix(12))
    }

    private static func fetchNewsFeed(_ feed: LindenNewsFeed) async -> [LindenNewsStory] {
        var request = URLRequest(url: feed.url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 9)
        request.setValue("application/rss+xml, application/xml, text/xml", forHTTPHeaderField: "Accept")
        request.setValue("LindenBrowser/0.3 (iOS)", forHTTPHeaderField: "User-Agent")
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode),
                  !data.isEmpty,
                  data.count <= 2_000_000 else { return [] }
            return LindenRSSParser(data: data, category: feed.category, label: feed.label).parse()
        } catch {
            NSLog("Linden news feed unavailable (%@): %@", feed.category, error.localizedDescription)
            return []
        }
    }

    private func renderSearchHTML(query: String, providerJSON: String) -> String {
        query.withCString { queryPointer in
            providerJSON.withCString { htmlPointer in
                guard let value = linden_render_search_html(queryPointer, htmlPointer) else {
                    return "<html><body style='background:#101113;color:white'>Search de Linden no pudo renderizarse.</body></html>"
                }
                defer { linden_string_free(value) }
                return String(cString: value)
            }
        }
    }

    @objc private func goHome() {
        performSearch(query: "")
    }

    @objc private func goBack() {
        if webView.canGoBack { webView.goBack() }
    }

    @objc private func goForward() {
        if webView.canGoForward { webView.goForward() }
    }

    private var currentBrowserURL: URL? {
        guard let url = webView.url else { return nil }
        guard Self.isSearchURL(url) else { return url }
        var components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        components?.queryItems = [URLQueryItem(name: "q", value: currentQuery)]
        return components?.url ?? url
    }

    private var historyStorePath: String {
        storePath(named: "history.json")
    }

    private var bookmarkStorePath: String {
        storePath(named: "bookmarks.json")
    }

    private func storePath(named filename: String) -> String {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? FileManager.default.temporaryDirectory
        return support.appendingPathComponent("Linden", isDirectory: true)
            .appendingPathComponent(filename, isDirectory: false).path
    }

    private func storeStatus(_ pointer: UnsafeMutablePointer<CChar>?) -> String? {
        guard let pointer else { return nil }
        defer { linden_string_free(pointer) }
        return String(cString: pointer)
    }

    private func recordVisit(url: URL, title: String) {
        let path = historyStorePath
        let pageTitle = title.isEmpty ? (url.host ?? url.absoluteString) : title
        let status = path.withCString { pathPointer in
            url.absoluteString.withCString { urlPointer in
                pageTitle.withCString { titlePointer in
                    storeStatus(linden_history_record(pathPointer, urlPointer, titlePointer))
                }
            }
        }
        if status != "ok" {
            NSLog("Linden could not save browser history: %@", status ?? "storage unavailable")
        }
    }

    private func readStoredPages(from path: String, using load: (UnsafePointer<CChar>?) -> UnsafeMutablePointer<CChar>?) -> [LindenStoredPage]? {
        let encoded = path.withCString { pointer -> String? in
            guard let value = load(pointer) else { return nil }
            defer { linden_string_free(value) }
            return String(cString: value)
        }
        guard let encoded, let data = encoded.data(using: .utf8) else { return nil }
        do {
            return try JSONDecoder().decode([LindenStoredPage].self, from: data)
        } catch {
            NSLog("Linden could not decode browser storage: %@", error.localizedDescription)
            return nil
        }
    }

    private func historyEntries() -> [LindenStoredPage]? {
        readStoredPages(from: historyStorePath, using: linden_history_list)
    }

    private func bookmarkEntries() -> [LindenStoredPage]? {
        readStoredPages(from: bookmarkStorePath, using: linden_bookmark_list)
    }

    private func openStoredPage(_ entry: LindenStoredPage) {
        guard let url = URL(string: entry.url) else { return }
        if Self.isSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            performSearch(query: query)
        } else {
            isShowingSearch = false
            addressField.text = url.absoluteString
            webView.load(URLRequest(url: url))
        }
    }

    private func presentBrowserSheet(_ sheet: UIAlertController) {
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 30, width: 1, height: 1)
        }
        present(sheet, animated: true)
    }

    private func saveCurrentBookmark() {
        guard let url = currentBrowserURL, !(Self.isSearchURL(url) && currentQuery.isEmpty) else {
            presentStoreAlert(title: "No hay una página para guardar", message: "Abre una página o realiza una búsqueda antes de añadir un marcador.")
            return
        }
        let path = bookmarkStorePath
        let title = (webView.title?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false)
            ? webView.title! : (url.host ?? url.absoluteString)
        let status = path.withCString { pathPointer in
            url.absoluteString.withCString { urlPointer in
                title.withCString { titlePointer in
                    storeStatus(linden_bookmark_add(pathPointer, urlPointer, titlePointer))
                }
            }
        }
        presentStoreAlert(
            title: status == "ok" ? "Marcador guardado" : "No se pudo guardar",
            message: status == "ok" ? title : (status ?? "El almacenamiento no está disponible.")
        )
    }

    private func showBookmarks() {
        guard let entries = bookmarkEntries() else {
            presentStoreAlert(title: "No se pudieron leer los marcadores", message: "El archivo local está dañado o no se puede acceder. Linden no lo sobrescribió.")
            return
        }
        let sheet = UIAlertController(
            title: "Marcadores",
            message: entries.isEmpty ? "Todavía no has guardado páginas." : "Páginas guardadas en este dispositivo.",
            preferredStyle: .actionSheet
        )
        for entry in entries.prefix(12) {
            sheet.addAction(UIAlertAction(title: entry.title, style: .default) { [weak self] _ in
                guard let self else { return }
                let options = UIAlertController(title: entry.title, message: entry.url, preferredStyle: .actionSheet)
                options.addAction(UIAlertAction(title: "Abrir", style: .default) { [weak self] _ in
                    self?.openStoredPage(entry)
                })
                options.addAction(UIAlertAction(title: "Eliminar marcador", style: .destructive) { [weak self] _ in
                    self?.removeBookmark(entry.url)
                })
                options.addAction(UIAlertAction(title: "Cancelar", style: .cancel))
                self.presentBrowserSheet(options)
            })
        }
        sheet.addAction(UIAlertAction(title: "Cerrar", style: .cancel))
        presentBrowserSheet(sheet)
    }

    private func removeBookmark(_ url: String) {
        let path = bookmarkStorePath
        let status = path.withCString { pathPointer in
            url.withCString { urlPointer in
                storeStatus(linden_bookmark_remove(pathPointer, urlPointer))
            }
        }
        presentStoreAlert(
            title: status == "ok" ? "Marcador eliminado" : "No se pudo eliminar",
            message: status == "ok" ? "La página se quitó de tus marcadores." : (status ?? "El almacenamiento no está disponible.")
        )
    }

    private func showHistory() {
        guard let entries = historyEntries() else {
            presentStoreAlert(title: "No se pudo leer el historial", message: "El archivo local está dañado o no se puede acceder. Linden no lo sobrescribió.")
            return
        }
        let sheet = UIAlertController(
            title: "Historial",
            message: entries.isEmpty ? "Todavía no hay páginas en el historial." : "Últimas páginas abiertas en este dispositivo.",
            preferredStyle: .actionSheet
        )
        for entry in entries.prefix(12) {
            sheet.addAction(UIAlertAction(title: entry.title, style: .default) { [weak self] _ in
                self?.openStoredPage(entry)
            })
        }
        if !entries.isEmpty {
            sheet.addAction(UIAlertAction(title: "Borrar historial", style: .destructive) { [weak self] _ in
                self?.clearHistory()
            })
        }
        sheet.addAction(UIAlertAction(title: "Cerrar", style: .cancel))
        presentBrowserSheet(sheet)
    }

    private func clearHistory() {
        let status = historyStorePath.withCString { pathPointer in
            storeStatus(linden_history_clear(pathPointer))
        }
        presentStoreAlert(
            title: status == "ok" ? "Historial eliminado" : "No se pudo borrar",
            message: status == "ok" ? "Los marcadores se conservaron." : (status ?? "El almacenamiento no está disponible.")
        )
    }

    private func presentStoreAlert(title: String, message: String) {
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Aceptar", style: .default))
        present(alert, animated: true)
    }

    @objc private func sharePage() {
        guard let currentURL = currentBrowserURL ?? URL(string: Self.searchBaseURL.absoluteString) else { return }
        let sharedURL: URL
        if Self.isSearchURL(currentURL) {
            var components = URLComponents(string: "https://es.wikipedia.org/w/index.php")
            components?.queryItems = [URLQueryItem(name: "search", value: currentQuery)]
            sharedURL = components?.url ?? currentURL
        } else {
            sharedURL = currentURL
        }
        let activity = UIActivityViewController(activityItems: [sharedURL], applicationActivities: nil)
        if let popover = activity.popoverPresentationController {
            popover.sourceView = view
            popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.maxY - 30, width: 1, height: 1)
        }
        present(activity, animated: true)
    }

    @objc private func reloadPage() {
        if isShowingSearch {
            performSearch(query: currentQuery)
        } else {
            webView.reload()
        }
    }

    private func updateNavigationControls() {
        backButton?.isEnabled = webView.canGoBack
        forwardButton?.isEnabled = webView.canGoForward
        backButton?.alpha = webView.canGoBack ? 1 : 0.38
        forwardButton?.alpha = webView.canGoForward ? 1 : 0.38
    }

    func textFieldShouldReturn(_ textField: UITextField) -> Bool {
        loadAddress()
        return true
    }

    private static func isSearchURL(_ url: URL) -> Bool {
        url.scheme?.lowercased() == "https" &&
            url.host?.lowercased() == searchHost &&
            url.path == searchPath
    }

    private static let searchHost = "example.org"
    private static let searchPath = "/search"
    private static let searchBaseURL = URL(string: "https://example.org/search?q=")!
    private static let searchAPIURL = "https://es.wikipedia.org/w/api.php"
    private static let maxProviderBytes = 1_500_000
}

private extension NSLayoutConstraint {
    func withPriority(_ priority: UILayoutPriority) -> NSLayoutConstraint {
        self.priority = priority
        return self
    }
}

private extension UITextField {
    func setLeftPadding(_ value: CGFloat) {
        let spacer = UIView(frame: CGRect(x: 0, y: 0, width: value, height: 1))
        leftView = spacer
        leftViewMode = .always
    }
}

extension LindenBrowserController: WKUIDelegate {
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard navigationAction.targetFrame == nil else { return nil }
        webView.load(navigationAction.request)
        return nil
    }
}

extension LindenBrowserController: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if let url = navigationAction.request.url, Self.isSearchURL(url) {
            let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "q" })?.value ?? ""
            decisionHandler(.cancel)
            performSearch(query: query)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        progressView.progress = 0.05
        progressView.alpha = 1
        if let url = webView.url, !Self.isSearchURL(url) {
            isShowingSearch = false
            addressField.text = url.absoluteString
        }
        updateNavigationControls()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let url = webView.url else { return }
        let isSearch = Self.isSearchURL(url)
        isShowingSearch = isSearch
        addressField.text = isSearch ? currentQuery : url.absoluteString
        if let storedURL = currentBrowserURL, !isSearch || !currentQuery.isEmpty {
            let title = isSearch ? currentQuery : (webView.title ?? url.host ?? url.absoluteString)
            recordVisit(url: storedURL, title: title)
        }
        updateNavigationControls()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        updateNavigationControls()
        progressView.alpha = 0
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        updateNavigationControls()
        progressView.alpha = 0
        guard (error as NSError).code != NSURLErrorCancelled else { return }
        let alert = UIAlertController(title: "No se pudo abrir la página", message: error.localizedDescription, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Aceptar", style: .default))
        if presentedViewController == nil { present(alert, animated: true) }
    }
}
